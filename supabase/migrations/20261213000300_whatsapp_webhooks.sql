-- Ingest the verified, normalized events and enqueue each one in the same transaction.
create function app_private.lock_customer_consent() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.customer_id::text,0));
  return new;
end;
$$;
revoke all on function app_private.lock_customer_consent() from public,anon,authenticated,service_role;
create trigger lock_customer_consent_before_insert
before insert on public.communication_consent_events
for each row execute function app_private.lock_customer_consent();

create function public.enqueue_whatsapp_events(p_events jsonb) returns integer
language plpgsql
set search_path = ''
as $$
declare v_event jsonb; v_id uuid; v_count integer := 0;
begin
  if jsonb_typeof(p_events) <> 'array' or jsonb_array_length(p_events) > 1000 then
    raise exception 'invalid_webhook_batch' using errcode = '22023';
  end if;
  for v_event in select value from jsonb_array_elements(p_events) loop
    insert into public.webhook_events(dedupe_key,event_type,payload)
    values(v_event->>'key',v_event->>'type',v_event)
    on conflict(provider,dedupe_key) do nothing
    returning id into v_id;
    if v_id is not null then
      insert into public.jobs(type,idempotency_key,payload,max_attempts)
      values('whatsapp_webhook','webhook:' || (v_event->>'key'),
        jsonb_build_object('event_id',v_id),5);
      v_count := v_count + 1;
    end if;
    v_id := null;
  end loop;
  return v_count;
end;
$$;

create function public.claim_whatsapp_job(p_lease_seconds integer default 30)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare v_job public.jobs%rowtype; v_event public.webhook_events%rowtype;
begin
  if p_lease_seconds < 5 or p_lease_seconds > 300 then
    raise exception 'invalid_lease' using errcode = '22023';
  end if;
  with exhausted as (
    update public.jobs set status='failed',finished_at=now(),
      lease_token=null,lease_expires_at=null,last_error_code='LEASE_EXHAUSTED'
    where type='whatsapp_webhook' and status='running'
      and lease_expires_at<now() and attempts>=max_attempts
    returning payload
  )
  update public.webhook_events e set status='failed',last_error_code='LEASE_EXHAUSTED'
  from exhausted x where e.id=(x.payload->>'event_id')::uuid;
  select * into v_job from public.jobs
  where type = 'whatsapp_webhook'
    and attempts < max_attempts
    and ((status = 'queued' and run_at <= now()) or
      (status = 'running' and lease_expires_at < now()))
  order by run_at,id for update skip locked limit 1;
  if not found then return null; end if;
  update public.jobs set status='running',attempts=attempts+1,
    lease_token=gen_random_uuid(),
    lease_expires_at=now()+make_interval(secs=>p_lease_seconds)
  where id=v_job.id returning * into v_job;
  select * into v_event from public.webhook_events
  where id=(v_job.payload->>'event_id')::uuid;
  return jsonb_build_object('job_id',v_job.id,'lease_token',v_job.lease_token,
    'event_id',v_event.id,'event',v_event.payload);
end;
$$;

create function public.complete_whatsapp_job(p_job_id uuid,p_lease_token uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare v_job public.jobs%rowtype; v_event public.webhook_events%rowtype;
  v_customer_id uuid; v_conversation_id uuid; v_message_id uuid; v_consent_event_id bigint;
  v_payload jsonb; v_status text; v_time timestamptz;
begin
  select * into v_job from public.jobs
  where id=p_job_id and status='running' and lease_token=p_lease_token
    and lease_expires_at > now() for update;
  if not found then raise exception 'job_lease_lost' using errcode='P0002'; end if;
  select * into v_event from public.webhook_events
  where id=(v_job.payload->>'event_id')::uuid for update;
  v_payload := v_event.payload;
  v_time := to_timestamp((v_payload->>'timestamp')::bigint);
  if v_event.event_type = 'inbound' then
    insert into public.customers(phone_e164,display_name)
    values('+' || (v_payload->>'from'),'WhatsApp customer')
    on conflict(phone_e164) do nothing;
    select id into v_customer_id from public.customers
    where phone_e164='+' || (v_payload->>'from');
    insert into public.conversations(customer_id,business_phone_number_id)
    values(v_customer_id,v_payload->>'phone_number_id')
    on conflict(customer_id,business_phone_number_id) do nothing;
    select id into v_conversation_id from public.conversations
    where customer_id=v_customer_id and business_phone_number_id=v_payload->>'phone_number_id';
    insert into public.messages(conversation_id,customer_id,direction,sender_type,
      message_type,status,provider_message_id,provider_occurred_at,body)
    values(v_conversation_id,v_customer_id,'inbound','customer',
      case when v_payload->>'message_type'='text' then 'text' else 'unsupported' end,
      'received',v_payload->>'message_id',v_time,v_payload->>'body')
    on conflict(provider_message_id) do nothing;
    if v_payload->>'message_type'='text'
      and lower(btrim(v_payload->>'body')) in ('stop','unsubscribe','opt out') then
      insert into public.communication_consent_events
        (customer_id,decision,source,evidence_reference,occurred_at)
      values(v_customer_id,'revoked','whatsapp_inbound',v_payload->>'message_id',v_time)
      on conflict(customer_id,channel,source,evidence_reference) do nothing
      returning id into v_consent_event_id;
      if v_consent_event_id is not null then
        insert into public.customer_activities(customer_id,activity_type,details)
        values(v_customer_id,'opted_out',jsonb_build_object('consent_event_id',v_consent_event_id));
      end if;
    end if;
  elsif v_event.event_type = 'status' then
    select id into v_message_id from public.messages
    where provider_message_id=v_payload->>'message_id' and direction='outbound'
    for update;
    if not found then raise exception 'outbound_message_pending' using errcode='P0002'; end if;
    v_status := v_payload->>'status';
    update public.messages set
      status=case
        when v_status='read' then 'read'
        when v_status='delivered' and status not in ('read') then 'delivered'
        when v_status='sent' and status in ('queued','sent') then 'sent'
        when v_status='failed' and status in ('queued','sent') then 'failed'
        else status end,
      sent_at=case when v_status='sent' then coalesce(sent_at,v_time) else sent_at end,
      delivered_at=case when v_status='delivered' then coalesce(delivered_at,v_time) else delivered_at end,
      read_at=case when v_status='read' then coalesce(read_at,v_time) else read_at end,
      failed_at=case when v_status='failed' then coalesce(failed_at,v_time) else failed_at end,
      failure_code=case when v_status='failed' then v_payload->>'failure_code' else failure_code end
    where id=v_message_id;
  else
    raise exception 'invalid_event_type' using errcode='22023';
  end if;
  update public.webhook_events set status='processed',processed_at=now() where id=v_event.id;
  update public.jobs set status='succeeded',finished_at=now(),
    lease_token=null,lease_expires_at=null where id=v_job.id;
end;
$$;

create function public.fail_whatsapp_job(p_job_id uuid,p_lease_token uuid,p_error_code text)
returns void
language plpgsql
set search_path = ''
as $$
declare v_job public.jobs%rowtype;
begin
  select * into v_job from public.jobs
  where id=p_job_id and status='running' and lease_token=p_lease_token
  for update;
  if not found then return; end if;
  update public.jobs set
    status=case when attempts>=max_attempts then 'failed' else 'queued' end,
    run_at=now()+make_interval(secs=>least(300,attempts*attempts*5)),
    finished_at=case when attempts>=max_attempts then now() else null end,
    lease_token=null,lease_expires_at=null,last_error_code=p_error_code
  where id=p_job_id;
  if v_job.attempts>=v_job.max_attempts then
    update public.webhook_events set status='failed',last_error_code=p_error_code
    where id=(v_job.payload->>'event_id')::uuid;
  end if;
end;
$$;

revoke all on function public.enqueue_whatsapp_events(jsonb),
  public.claim_whatsapp_job(integer),
  public.complete_whatsapp_job(uuid,uuid),
  public.fail_whatsapp_job(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.enqueue_whatsapp_events(jsonb),
  public.claim_whatsapp_job(integer),
  public.complete_whatsapp_job(uuid,uuid),
  public.fail_whatsapp_job(uuid,uuid,text) to service_role;
alter table public.messages
  add column send_fingerprint text,
  add column send_mode text check (send_mode in ('mock','live'));

create function public.reserve_whatsapp_message(
  p_customer_id uuid,p_phone_number_id text,p_template_id uuid,p_body text,
  p_send_key text,p_actor uuid,p_mode text,p_fingerprint text
) returns jsonb
language plpgsql
set search_path = ''
as $$
declare v_customer public.customers%rowtype; v_conversation uuid;
  v_template public.whatsapp_templates%rowtype; v_existing public.messages%rowtype; v_message uuid;
  v_consent text;
begin
  select * into v_existing from public.messages where send_key=p_send_key;
  if found then
    if v_existing.send_fingerprint is distinct from p_fingerprint then
      raise exception 'idempotency_key_conflict' using errcode='P0001';
    end if;
    return jsonb_build_object('id',v_existing.id,'created',false);
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_customer_id::text,0));
  select * into v_customer from public.customers where id=p_customer_id for update;
  if not found then raise exception 'customer_not_found' using errcode='P0002'; end if;
  if v_customer.status <> 'active' then raise exception 'customer_inactive' using errcode='P0001'; end if;
  if (p_mode='mock' and not v_customer.is_test)
      or (p_mode='live' and v_customer.is_test)
      or p_mode not in ('mock','live') then
    raise exception 'mode_customer_mismatch' using errcode='P0001';
  end if;
  select decision into v_consent from public.communication_consent_events
    where customer_id=p_customer_id and channel='whatsapp' and occurred_at<=now()
    order by occurred_at desc,id desc limit 1;
  if v_consent is distinct from 'granted' then
    raise exception 'consent_required' using errcode='P0001';
  end if;
  if p_template_id is not null then
    select * into v_template from public.whatsapp_templates where id=p_template_id;
    if not found or v_template.approval_status<>'approved' then
      raise exception 'template_not_approved' using errcode='P0001';
    end if;
  else
    if p_body is null or btrim(p_body)='' then
      raise exception 'text_required' using errcode='22023';
    end if;
    if not exists(
      select 1 from public.messages m join public.conversations c on c.id=m.conversation_id
      where m.customer_id=p_customer_id and c.business_phone_number_id=p_phone_number_id
        and m.direction='inbound' and m.provider_occurred_at>now()-interval '24 hours'
        and m.provider_occurred_at<=now()
    ) then raise exception 'service_window_closed' using errcode='P0001'; end if;
  end if;
  insert into public.conversations(customer_id,business_phone_number_id)
    values(p_customer_id,p_phone_number_id)
    on conflict(customer_id,business_phone_number_id) do nothing;
  select id into v_conversation from public.conversations
    where customer_id=p_customer_id and business_phone_number_id=p_phone_number_id;
  insert into public.messages(conversation_id,customer_id,template_id,staff_user_id,
    direction,sender_type,message_type,status,send_key,body,send_fingerprint,send_mode)
  values(v_conversation,p_customer_id,p_template_id,p_actor,'outbound','agent',
    case when p_template_id is null then 'text' else 'template' end,'queued',p_send_key,p_body,p_fingerprint,p_mode)
  on conflict(send_key) do nothing returning id into v_message;
  if v_message is null then
    select * into v_existing from public.messages where send_key=p_send_key;
    if v_existing.send_fingerprint is distinct from p_fingerprint then
      raise exception 'idempotency_key_conflict' using errcode='P0001';
    end if;
    v_message := v_existing.id;
    return jsonb_build_object('id',v_message,'created',false);
  end if;
  return jsonb_build_object('id',v_message,'created',true,
    'phone_e164',v_customer.phone_e164,
    'template_name',v_template.name,'template_language',v_template.language_code);
end;
$$;

create function public.complete_whatsapp_send(
  p_message_id uuid,p_provider_message_id text,p_failure_code text
) returns void
language plpgsql
set search_path = ''
as $$
begin
  update public.messages set
    provider_message_id=coalesce(p_provider_message_id,provider_message_id),
    status=case when p_provider_message_id is not null then
      case when status in ('read','delivered') then status else 'sent' end
      else 'failed' end,
    sent_at=case when p_provider_message_id is not null then coalesce(sent_at,now()) else sent_at end,
    failed_at=case when p_provider_message_id is null then now() else failed_at end,
    failure_code=p_failure_code
  where id=p_message_id and direction='outbound' and status in ('queued','sent','delivered','read');
  if not found then raise exception 'outbound_message_not_found' using errcode='P0002'; end if;
end;
$$;

revoke all on function public.reserve_whatsapp_message(uuid,text,uuid,text,text,uuid,text,text),
  public.complete_whatsapp_send(uuid,text,text) from public,anon,authenticated;
grant execute on function public.reserve_whatsapp_message(uuid,text,uuid,text,text,uuid,text,text),
  public.complete_whatsapp_send(uuid,text,text) to service_role;
