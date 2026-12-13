-- Campaign snapshots, persistent dispatch jobs, and policy checks.
alter table public.campaigns
  add column parameter_map jsonb not null default '{}'::jsonb
    check (jsonb_typeof(parameter_map) = 'object'),
  add column phone_number_id text,
  add column business_account_id text,
  add column send_mode text check (send_mode in ('mock','live'));

alter table public.campaigns drop constraint campaigns_status_check;
alter table public.campaigns add constraint campaigns_status_check
  check (status in ('draft','scheduled','running','paused','completed','cancelled','failed'));

alter table public.campaign_recipients drop constraint campaign_recipients_status_check;
alter table public.campaign_recipients add constraint campaign_recipients_status_check
  check (status in ('pending','queued','submitted','skipped','failed','uncertain'));

create index messages_customer_recent_outbound_idx
  on public.messages(customer_id,created_at desc)
  where direction='outbound';
create index jobs_campaign_due_idx on public.jobs(type,run_at,id)
  where status='queued' and type='campaign_send';

create function public.save_campaign(p_id uuid,p_name text,p_segment_id uuid,
  p_template_id uuid,p_parameter_map jsonb,p_actor uuid) returns uuid
language plpgsql set search_path = '' as $$
declare v_id uuid; v_template public.whatsapp_templates%rowtype; v_required integer;
  v_key text; v_value text;
begin
  if length(btrim(p_name)) not between 1 and 120 or
    jsonb_typeof(p_parameter_map) <> 'object' or
    not exists(select 1 from public.segments where id=p_segment_id and status='active') then
    raise exception 'invalid_campaign' using errcode='P0001';
  end if;
  select * into v_template from public.whatsapp_templates where id=p_template_id;
  if not found or v_template.approval_status <> 'approved' or v_template.category <> 'marketing' then
    raise exception 'template_not_eligible' using errcode='P0001';
  end if;
  if exists(select 1 from jsonb_array_elements(v_template.components) component
    where upper(component->>'type') <> 'BODY' and component::text ~ '\{\{[0-9]+\}\}') then
    raise exception 'unsupported_template_parameters' using errcode='P0001';
  end if;
  -- Count provider placeholders in approved template text. Every slot needs a mapping.
  select coalesce(max((hit)[1]::integer),0) into v_required
  from jsonb_array_elements(v_template.components) component,
    regexp_matches(component::text,'\{\{([0-9]+)\}\}','g') hit;
  if (select count(*) from jsonb_object_keys(p_parameter_map)) <> v_required then
    raise exception 'parameter_count_mismatch' using errcode='P0001';
  end if;
  for v_key,v_value in select key,value from jsonb_each_text(p_parameter_map) loop
    if v_key !~ '^[1-9][0-9]*$' or v_key::integer > v_required or
      v_value not in ('display_name','phone_e164') then
      raise exception 'invalid_parameter_map' using errcode='P0001';
    end if;
  end loop;
  if p_id is null then
    insert into public.campaigns(name,segment_id,template_id,parameter_map,created_by)
    values(p_name,p_segment_id,p_template_id,p_parameter_map,p_actor) returning id into v_id;
  else
    update public.campaigns set name=p_name,segment_id=p_segment_id,
      template_id=p_template_id,parameter_map=p_parameter_map
    where id=p_id and status='draft' returning id into v_id;
    if v_id is null then raise exception 'campaign_not_editable' using errcode='P0002'; end if;
  end if;
  return v_id;
end; $$;

create function public.preview_campaign(p_id uuid,p_mode text,p_daily_limit integer,
  p_cooldown_hours integer) returns jsonb
language plpgsql set search_path = '' as $$
declare v_campaign public.campaigns%rowtype; v_total integer; v_eligible integer;
  v_components jsonb; v_sample jsonb;
begin
  select * into v_campaign from public.campaigns where id=p_id;
  if not found then raise exception 'campaign_not_found' using errcode='P0002'; end if;
  if p_daily_limit < 1 or p_cooldown_hours < 0 or p_cooldown_hours > 720 then
    raise exception 'invalid_policy' using errcode='22023'; end if;
  select count(*),count(*) filter (where c.status='active'
      and ((p_mode='mock' and c.is_test) or (p_mode='live' and not c.is_test))
      and (select e.decision from public.communication_consent_events e
        where e.customer_id=c.id and e.channel='whatsapp' and e.occurred_at<=now()
        order by e.occurred_at desc,e.id desc limit 1)='granted'
      and not exists(select 1 from public.messages m where m.customer_id=c.id
        and m.direction='outbound' and m.created_at>now()-make_interval(hours=>p_cooldown_hours)))
  into v_total,v_eligible
  from public.segment_customers sc join public.customers c on c.id=sc.customer_id
  where sc.segment_id=v_campaign.segment_id;
  select components into v_components from public.whatsapp_templates where id=v_campaign.template_id;
  select coalesce(jsonb_agg(jsonb_build_object('customerId',sample.id,
    'displayName',sample.display_name)),'[]'::jsonb) into v_sample
  from (select c.id,c.display_name from public.segment_customers sc
    join public.customers c on c.id=sc.customer_id
    where sc.segment_id=v_campaign.segment_id and c.status='active'
      and ((p_mode='mock' and c.is_test) or (p_mode='live' and not c.is_test))
    order by c.id limit 5) sample;
  return jsonb_build_object('segmentCount',v_total,'eligibleNow',v_eligible,
    'dailyLimit',p_daily_limit,'templateId',v_campaign.template_id,
    'templateComponents',v_components,'parameterMap',v_campaign.parameter_map,
    'sample',v_sample,
    'asOf',now(),'note','Eligibility is checked again immediately before dispatch');
end; $$;

create function public.schedule_campaign(p_id uuid,p_at timestamptz,p_phone_number_id text,
  p_business_account_id text,p_mode text) returns integer
language plpgsql set search_path = '' as $$
declare v_campaign public.campaigns%rowtype; v_count integer;
begin
  select * into v_campaign from public.campaigns where id=p_id for update;
  if not found then raise exception 'campaign_not_found' using errcode='P0002'; end if;
  if v_campaign.status <> 'draft' or p_at < now() or p_mode not in ('mock','live') or
    coalesce(btrim(p_phone_number_id),'')='' then
    raise exception 'campaign_not_schedulable' using errcode='P0001'; end if;
  if not exists(select 1 from public.whatsapp_templates where id=v_campaign.template_id
    and approval_status='approved' and category='marketing'
    and (p_business_account_id is null or business_account_id=p_business_account_id)) then
    raise exception 'template_not_eligible' using errcode='P0001'; end if;
  insert into public.campaign_recipients(campaign_id,customer_id,template_parameters)
  select p_id,sc.customer_id,v_campaign.parameter_map
  from public.segment_customers sc where sc.segment_id=v_campaign.segment_id
  on conflict(campaign_id,customer_id) do nothing;
  get diagnostics v_count = row_count;
  if v_count=0 then raise exception 'empty_segment' using errcode='P0001'; end if;
  insert into public.jobs(type,idempotency_key,payload,run_at,max_attempts)
  select 'campaign_send','campaign:'||r.id::text,jsonb_build_object('recipient_id',r.id),p_at,5
  from public.campaign_recipients r where r.campaign_id=p_id
  on conflict(idempotency_key) do nothing;
  update public.campaigns set status='scheduled',scheduled_at=p_at,
    phone_number_id=p_phone_number_id,business_account_id=p_business_account_id,
    send_mode=p_mode where id=p_id;
  return v_count;
end; $$;

create function public.change_campaign_status(p_id uuid,p_action text) returns text
language plpgsql set search_path = '' as $$
declare v_status text;
begin
  update public.campaigns set status=case p_action when 'pause' then 'paused'
    when 'resume' then 'scheduled' when 'cancel' then 'cancelled' end,
    finished_at=case when p_action='cancel' then now() else finished_at end
  where id=p_id and ((p_action='pause' and status in ('scheduled','running'))
    or (p_action='resume' and status='paused')
    or (p_action='cancel' and status in ('draft','scheduled','running','paused')))
  returning status into v_status;
  if v_status is null then raise exception 'invalid_campaign_transition' using errcode='P0001'; end if;
  if p_action='cancel' then
    update public.jobs j set status='cancelled',finished_at=now()
    from public.campaign_recipients r where r.campaign_id=p_id
      and j.type='campaign_send' and j.payload->>'recipient_id'=r.id::text
      and j.status='queued';
    update public.campaign_recipients set status='skipped',outcome_code='CAMPAIGN_CANCELLED'
      where campaign_id=p_id and status='pending';
  end if;
  return v_status;
end; $$;

create function public.delete_campaign(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.campaigns where id=p_id and status='draft';
  if not found then raise exception 'campaign_not_deletable' using errcode='P0002'; end if;
end; $$;

create function public.claim_campaign_job(p_lease_seconds integer default 60) returns jsonb
language plpgsql set search_path = '' as $$
declare v_job public.jobs%rowtype;
begin
  if p_lease_seconds < 15 or p_lease_seconds > 300 then
    raise exception 'invalid_lease' using errcode='22023'; end if;
  with exhausted as (
    update public.jobs set status='failed',finished_at=now(),lease_token=null,
      lease_expires_at=null,last_error_code='LEASE_EXHAUSTED'
    where type='campaign_send' and status='running' and lease_expires_at<now()
      and attempts>=max_attempts returning payload
  )
  update public.campaign_recipients r set status='failed',outcome_code='LEASE_EXHAUSTED'
  from exhausted e where r.id=(e.payload->>'recipient_id')::uuid and r.status='pending';
  update public.campaigns c set status='completed',finished_at=now()
  where c.status in ('scheduled','running') and not exists(
    select 1 from public.campaign_recipients r where r.campaign_id=c.id
      and r.status in ('pending','queued'));
  select j.* into v_job from public.jobs j
    join public.campaign_recipients r on r.id=(j.payload->>'recipient_id')::uuid
    join public.campaigns c on c.id=r.campaign_id
  where j.type='campaign_send' and j.attempts<j.max_attempts
    and c.status in ('scheduled','running')
    and ((j.status='queued' and j.run_at<=now()) or
      (j.status='running' and j.lease_expires_at<now()))
  order by j.run_at,j.id for update of j skip locked limit 1;
  if not found then return null; end if;
  update public.jobs set status='running',attempts=attempts+1,
    lease_token=gen_random_uuid(),lease_expires_at=now()+make_interval(secs=>p_lease_seconds)
  where id=v_job.id returning * into v_job;
  return jsonb_build_object('job_id',v_job.id,'lease_token',v_job.lease_token,
    'recipient_id',v_job.payload->>'recipient_id');
end; $$;

create function public.prepare_campaign_send(p_job_id uuid,p_lease_token uuid,
  p_daily_limit integer,p_cooldown_hours integer) returns jsonb
language plpgsql set search_path = '' as $$
declare v_job public.jobs%rowtype; v_rec public.campaign_recipients%rowtype;
  v_campaign public.campaigns%rowtype; v_customer public.customers%rowtype;
  v_template public.whatsapp_templates%rowtype; v_message_id uuid; v_conversation uuid;
  v_params jsonb:='[]'::jsonb; v_key text; v_source text; v_value text;
  v_reason text;
begin
  if p_daily_limit<1 or p_cooldown_hours<0 or p_cooldown_hours>720 then
    raise exception 'invalid_policy' using errcode='22023'; end if;
  select * into v_job from public.jobs where id=p_job_id and status='running'
    and lease_token=p_lease_token and lease_expires_at>now() for update;
  if not found then raise exception 'job_lease_lost' using errcode='P0002'; end if;
  select * into v_rec from public.campaign_recipients
    where id=(v_job.payload->>'recipient_id')::uuid for update;
  select * into v_campaign from public.campaigns where id=v_rec.campaign_id for update;
  if v_campaign.status='paused' then
    update public.jobs set status='queued',run_at=now()+interval '5 seconds',
      lease_token=null,lease_expires_at=null,attempts=attempts-1 where id=v_job.id;
    return jsonb_build_object('action','deferred');
  end if;
  if v_campaign.status not in ('scheduled','running') then v_reason:='CAMPAIGN_INACTIVE'; end if;
  if v_rec.status<>'pending' then
    if v_rec.status='queued' then
      update public.campaign_recipients set status='uncertain',outcome_code='PREVIOUS_ATTEMPT'
        where id=v_rec.id;
    end if;
    update public.jobs set status='succeeded',finished_at=now(),lease_token=null,
      lease_expires_at=null where id=v_job.id;
    if not exists(select 1 from public.campaign_recipients where campaign_id=v_campaign.id
      and status in ('pending','queued')) then
      update public.campaigns set status='completed',finished_at=now()
        where id=v_campaign.id and status='running';
    end if;
    return jsonb_build_object('action','already_reserved');
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_rec.customer_id::text,0));
  perform pg_advisory_xact_lock(91004501); -- serialize the global daily cap
  select * into v_customer from public.customers where id=v_rec.customer_id for update;
  select * into v_template from public.whatsapp_templates where id=v_campaign.template_id;
  if v_reason is null and (v_customer.status<>'active' or
    (v_campaign.send_mode='mock' and not v_customer.is_test) or
    (v_campaign.send_mode='live' and v_customer.is_test)) then v_reason:='CUSTOMER_INELIGIBLE'; end if;
  if v_reason is null and not exists(select 1 from public.communication_consent_events e
    where e.customer_id=v_customer.id and e.channel='whatsapp' and e.occurred_at<=now()
      and e.decision='granted' and e.id=(select x.id from public.communication_consent_events x
        where x.customer_id=v_customer.id and x.channel='whatsapp' and x.occurred_at<=now()
        order by x.occurred_at desc,x.id desc limit 1)) then v_reason:='CONSENT_REQUIRED'; end if;
  if v_reason is null and (v_template.approval_status<>'approved' or
    v_template.category<>'marketing' or
    (v_campaign.business_account_id is not null and
      v_template.business_account_id<>v_campaign.business_account_id))
    then v_reason:='TEMPLATE_INELIGIBLE'; end if;
  if v_reason is null and exists(select 1 from public.messages m where m.customer_id=v_customer.id
    and m.direction='outbound' and m.created_at>now()-make_interval(hours=>p_cooldown_hours))
    then v_reason:='FREQUENCY_CAP'; end if;
  if v_reason is not null then
    update public.campaign_recipients set status='skipped',outcome_code=v_reason where id=v_rec.id;
    update public.jobs set status='succeeded',finished_at=now(),lease_token=null,
      lease_expires_at=null where id=v_job.id;
    if not exists(select 1 from public.campaign_recipients where campaign_id=v_campaign.id
      and status in ('pending','queued')) then
      update public.campaigns set status='completed',finished_at=now()
        where id=v_campaign.id and status in ('scheduled','running');
    end if;
    return jsonb_build_object('action','skipped','reason',v_reason);
  end if;
  if (select count(*) from public.messages m where m.direction='outbound'
      and m.created_at>=date_trunc('day',now()) and m.created_at<date_trunc('day',now())+interval '1 day')>=p_daily_limit then
    update public.jobs set status='queued',run_at=date_trunc('day',now())+interval '1 day',
      lease_token=null,lease_expires_at=null,attempts=attempts-1 where id=v_job.id;
    return jsonb_build_object('action','deferred');
  end if;
  for v_key,v_source in select key,value from jsonb_each_text(v_rec.template_parameters)
    order by key::integer loop
    v_value:=case v_source when 'display_name' then v_customer.display_name
      when 'phone_e164' then v_customer.phone_e164 end;
    v_params:=v_params||jsonb_build_array(jsonb_build_object('type','text','text',v_value));
  end loop;
  insert into public.conversations(customer_id,business_phone_number_id)
    values(v_customer.id,v_campaign.phone_number_id)
    on conflict(customer_id,business_phone_number_id) do nothing;
  select id into v_conversation from public.conversations where customer_id=v_customer.id
    and business_phone_number_id=v_campaign.phone_number_id;
  insert into public.messages(conversation_id,customer_id,campaign_recipient_id,template_id,
    direction,sender_type,message_type,status,send_key,send_fingerprint,send_mode)
  values(v_conversation,v_customer.id,v_rec.id,v_campaign.template_id,
    'outbound','system','template','queued','campaign:'||v_rec.id::text,
    v_rec.id::text,v_campaign.send_mode)
  on conflict(send_key) do nothing returning id into v_message_id;
  if v_message_id is null then
    update public.campaign_recipients set status='uncertain',outcome_code='PREVIOUS_ATTEMPT'
      where id=v_rec.id;
    update public.jobs set status='succeeded',finished_at=now(),lease_token=null,
      lease_expires_at=null where id=v_job.id;
    return jsonb_build_object('action','already_reserved');
  end if;
  update public.campaign_recipients set status='queued' where id=v_rec.id;
  update public.campaigns set status='running',started_at=coalesce(started_at,now())
    where id=v_campaign.id and status='scheduled';
  return jsonb_build_object('action','send','message_id',v_message_id,
    'phone_e164',v_customer.phone_e164,'phone_number_id',v_campaign.phone_number_id,
    'template_name',v_template.name,'template_language',v_template.language_code,
    'components',case when jsonb_array_length(v_params)=0 then '[]'::jsonb else
      jsonb_build_array(jsonb_build_object('type','body','parameters',v_params)) end);
end; $$;

create function public.finish_campaign_send(p_job_id uuid,p_lease_token uuid,
  p_message_id uuid,p_provider_id text,p_outcome text) returns void
language plpgsql set search_path = '' as $$
declare v_rec_id uuid; v_campaign_id uuid;
begin
  select campaign_recipient_id into v_rec_id from public.messages where id=p_message_id
    and send_key='campaign:'||(select payload->>'recipient_id' from public.jobs where id=p_job_id);
  if v_rec_id is null then raise exception 'message_not_found' using errcode='P0002'; end if;
  select campaign_id into v_campaign_id from public.campaign_recipients where id=v_rec_id;
  -- Provider outcome is durable even if the lease expired while the request was in flight.
  if p_provider_id is not null then
    perform public.complete_whatsapp_send(p_message_id,p_provider_id,null);
    update public.campaign_recipients set status='submitted',outcome_code=null where id=v_rec_id;
  else
    update public.messages set status=case when p_outcome='UNCERTAIN' then status else 'failed' end,
      failure_code=p_outcome,failed_at=case when p_outcome='UNCERTAIN' then null else now() end
      where id=p_message_id and provider_message_id is null;
    update public.campaign_recipients set status=case when p_outcome='UNCERTAIN' then 'uncertain' else 'failed' end,
      outcome_code=p_outcome where id=v_rec_id and status<>'submitted';
  end if;
  update public.jobs set status='succeeded',finished_at=now(),lease_token=null,
    lease_expires_at=null where id=p_job_id and status='running' and lease_token=p_lease_token;
  if not exists(select 1 from public.campaign_recipients where campaign_id=v_campaign_id
    and status in ('pending','queued')) then
    update public.campaigns set status='completed',finished_at=now()
      where id=v_campaign_id and status='running';
  end if;
end; $$;

create function public.fail_campaign_job(p_job_id uuid,p_lease_token uuid,p_code text)
returns void language plpgsql set search_path = '' as $$
declare v_job public.jobs%rowtype;
begin
  select * into v_job from public.jobs where id=p_job_id and status='running'
    and lease_token=p_lease_token for update;
  if not found then return; end if;
  update public.jobs set status=case when attempts>=max_attempts then 'failed' else 'queued' end,
    run_at=now()+make_interval(secs=>least(3600,power(2,attempts)::integer*5)),
    finished_at=case when attempts>=max_attempts then now() else null end,
    lease_token=null,lease_expires_at=null,last_error_code=p_code where id=p_job_id;
  if v_job.attempts>=v_job.max_attempts then
    update public.campaign_recipients set status='failed',outcome_code=p_code
      where id=(v_job.payload->>'recipient_id')::uuid and status='pending';
    update public.campaigns c set status='completed',finished_at=now()
      where c.status in ('scheduled','running') and c.id=(select r.campaign_id
        from public.campaign_recipients r where r.id=(v_job.payload->>'recipient_id')::uuid)
        and not exists(select 1 from public.campaign_recipients r
          where r.campaign_id=c.id and r.status in ('pending','queued'));
  end if;
end; $$;

revoke all on function public.save_campaign(uuid,text,uuid,uuid,jsonb,uuid),
  public.preview_campaign(uuid,text,integer,integer),
  public.schedule_campaign(uuid,timestamptz,text,text,text),
  public.change_campaign_status(uuid,text),public.delete_campaign(uuid),
  public.claim_campaign_job(integer),
  public.prepare_campaign_send(uuid,uuid,integer,integer),
  public.finish_campaign_send(uuid,uuid,uuid,text,text),
  public.fail_campaign_job(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.save_campaign(uuid,text,uuid,uuid,jsonb,uuid),
  public.preview_campaign(uuid,text,integer,integer),
  public.schedule_campaign(uuid,timestamptz,text,text,text),
  public.change_campaign_status(uuid,text),public.delete_campaign(uuid),
  public.claim_campaign_job(integer),
  public.prepare_campaign_send(uuid,uuid,integer,integer),
  public.finish_campaign_send(uuid,uuid,uuid,text,text),
  public.fail_campaign_job(uuid,uuid,text) to service_role;
