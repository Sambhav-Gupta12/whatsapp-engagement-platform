-- Phase 7.5B: durable, source-linked engagement jobs for newly persisted inbound messages.
alter table public.messages add constraint messages_engagement_source_unique
  unique(id,conversation_id,customer_id);
alter table public.jobs
  add column engagement_source_message_id uuid,
  add column engagement_conversation_id uuid,
  add column engagement_customer_id uuid;
alter table public.jobs add constraint jobs_engagement_source_fk
  foreign key(engagement_source_message_id,engagement_conversation_id,engagement_customer_id)
  references public.messages(id,conversation_id,customer_id);
alter table public.jobs add constraint jobs_engagement_fields_check check (
  (type='engagement_process' and engagement_source_message_id is not null
    and engagement_conversation_id is not null and engagement_customer_id is not null)
  or (type<>'engagement_process' and engagement_source_message_id is null
    and engagement_conversation_id is null and engagement_customer_id is null));
create unique index jobs_engagement_source_unique
  on public.jobs(engagement_source_message_id)
  where engagement_source_message_id is not null;
create unique index jobs_engagement_one_running_per_conversation
  on public.jobs(engagement_conversation_id)
  where type='engagement_process' and status='running';
create index jobs_engagement_due_idx on public.jobs(run_at,id)
  where type='engagement_process' and status='queued';

-- Set only by complete_whatsapp_job_with_engagement in the webhook worker RPC.
-- This trigger runs after the Phase 7.5A restriction trigger; all effects commit
-- together, and the job cannot be claimed before the inbound transaction commits.
create function app_private.enqueue_inbound_engagement() returns trigger
language plpgsql set search_path = '' as $$
declare v_latest uuid;
begin
  if new.direction<>'inbound' or
    current_setting('app.engagement_auto_process',true) is distinct from 'on' then
    return new;
  end if;
  perform 1 from public.conversations where id=new.conversation_id for update;
  insert into public.jobs(type,idempotency_key,payload,
    engagement_source_message_id,engagement_conversation_id,engagement_customer_id,max_attempts)
  values('engagement_process','engagement-process:'||new.id::text,'{}'::jsonb,
    new.id,new.conversation_id,new.customer_id,5);
  select id into v_latest from public.messages
    where conversation_id=new.conversation_id and direction='inbound'
    order by created_at desc,id desc limit 1;
  update public.jobs set status='cancelled',finished_at=now(),
    last_error_code='SUPERSEDED'
    where type='engagement_process' and engagement_conversation_id=new.conversation_id
      and status='queued' and engagement_source_message_id<>v_latest;
  return new;
end; $$;
revoke all on function app_private.enqueue_inbound_engagement()
  from public,anon,authenticated,service_role;
create trigger enqueue_inbound_engagement_after_insert
after insert on public.messages for each row
execute function app_private.enqueue_inbound_engagement();

create function public.complete_whatsapp_job_with_engagement(
  p_job_id uuid,p_lease_token uuid,p_auto_enabled boolean
) returns void language plpgsql set search_path = '' as $$
declare v_previous text;
begin
  v_previous:=current_setting('app.engagement_auto_process',true);
  perform set_config('app.engagement_auto_process',
    case when coalesce(p_auto_enabled,false) then 'on' else 'off' end,true);
  perform public.complete_whatsapp_job(p_job_id,p_lease_token);
  perform set_config('app.engagement_auto_process',coalesce(v_previous,'off'),true);
end; $$;
revoke all on function public.complete_whatsapp_job_with_engagement(uuid,uuid,boolean)
  from public,anon,authenticated;
grant execute on function public.complete_whatsapp_job_with_engagement(uuid,uuid,boolean)
  to service_role;

create function public.claim_engagement_process_job(p_lease_seconds integer default 180)
returns jsonb language plpgsql set search_path = '' as $$
declare v_job public.jobs%rowtype;
begin
  if p_lease_seconds<60 or p_lease_seconds>300 then
    raise exception 'invalid_lease' using errcode='22023'; end if;
  update public.jobs set status='failed',finished_at=now(),lease_token=null,
    lease_expires_at=null,last_error_code='LEASE_EXHAUSTED'
    where type='engagement_process' and status='running'
      and lease_expires_at<now() and attempts>=max_attempts;
  select * into v_job from public.jobs j
    where j.type='engagement_process' and j.attempts<j.max_attempts
      and ((j.status='queued' and j.run_at<=now()) or
        (j.status='running' and j.lease_expires_at<now()))
      and not exists(select 1 from public.jobs other
        where other.type='engagement_process' and other.status='running'
          and other.engagement_conversation_id=j.engagement_conversation_id
          and other.id<>j.id and other.lease_expires_at>=now())
    order by case when j.status='running' then 0 else 1 end,j.run_at,j.id
    for update of j skip locked limit 1;
  if not found then return null; end if;
  update public.jobs set status='running',attempts=attempts+1,
    lease_token=gen_random_uuid(),lease_expires_at=now()+make_interval(secs=>p_lease_seconds)
    where id=v_job.id returning * into v_job;
  return jsonb_build_object('job_id',v_job.id,'lease_token',v_job.lease_token,
    'conversation_id',v_job.engagement_conversation_id,
    'customer_id',v_job.engagement_customer_id,
    'source_message_id',v_job.engagement_source_message_id);
end; $$;

-- Run immediately before AI work and again after a conflict. Terminal outcomes
-- are recorded here, so a crash after decision application needs no second AI call.
create function public.prepare_engagement_process_job(p_job_id uuid,p_lease_token uuid)
returns text language plpgsql set search_path = '' as $$
declare v_job public.jobs%rowtype; v_latest uuid; v_valid boolean;
begin
  select * into v_job from public.jobs where id=p_job_id and type='engagement_process'
    and status='running' and lease_token=p_lease_token and lease_expires_at>now()
    for update;
  if not found then raise exception 'job_lease_lost' using errcode='P0002'; end if;
  select (m.direction='inbound' and m.conversation_id=v_job.engagement_conversation_id
    and m.customer_id=v_job.engagement_customer_id) into v_valid
    from public.messages m where m.id=v_job.engagement_source_message_id;
  if v_valid is distinct from true then
    update public.jobs set status='failed',finished_at=now(),lease_token=null,
      lease_expires_at=null,last_error_code='INVALID_SOURCE' where id=p_job_id;
    return 'invalid';
  end if;
  if exists(select 1 from public.engagement_decisions
    where source_message_id=v_job.engagement_source_message_id) then
    update public.jobs set status='succeeded',finished_at=now(),lease_token=null,
      lease_expires_at=null,last_error_code='ALREADY_DECIDED' where id=p_job_id;
    return 'already_decided';
  end if;
  select id into v_latest from public.messages
    where conversation_id=v_job.engagement_conversation_id and direction='inbound'
    order by created_at desc,id desc limit 1;
  if v_latest is distinct from v_job.engagement_source_message_id then
    update public.jobs set status='cancelled',finished_at=now(),lease_token=null,
      lease_expires_at=null,last_error_code='SUPERSEDED' where id=p_job_id;
    return 'superseded';
  end if;
  return 'process';
end; $$;

-- Worker execution has the same decision semantics as the manual API plus a
-- current lease/source check in the very transaction that applies the decision.
create function public.apply_engagement_decision_for_job(
  p_job_id uuid,p_lease_token uuid,
  p_conversation_id uuid,p_source_message_id uuid,p_expected_version bigint,
  p_action text,p_reason_codes text[],p_proposed_text text,p_requested_at timestamptz,
  p_template_id uuid,p_mode text,p_business_account_id text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_action text:=p_action; v_reasons text[]:=p_reason_codes;
begin
  perform 1 from public.jobs where id=p_job_id and type='engagement_process'
    and status='running' and lease_token=p_lease_token and lease_expires_at>now()
    and engagement_conversation_id=p_conversation_id
    and engagement_source_message_id=p_source_message_id for update;
  if not found then raise exception 'job_lease_lost' using errcode='P0002'; end if;
  perform 1 from public.conversations where id=p_conversation_id for update;
  perform 1 from public.customers customer join public.conversations c
    on c.customer_id=customer.id where c.id=p_conversation_id for update of customer;
  if exists(select 1 from public.conversations c join public.customers customer
    on customer.id=c.customer_id where c.id=p_conversation_id
      and (customer.status<>'active' or (p_mode='mock' and not customer.is_test)
        or (p_mode='live' and customer.is_test))) then
    v_action:='none'; v_reasons:=array['CUSTOMER_INELIGIBLE'];
  end if;
  return public.apply_engagement_decision(p_conversation_id,p_source_message_id,
    p_expected_version,v_action,v_reasons,p_proposed_text,p_requested_at,
    p_template_id,p_mode,p_business_account_id);
end; $$;

create function public.renew_engagement_process_lease(
  p_job_id uuid,p_lease_token uuid,p_lease_seconds integer default 180
) returns void language plpgsql set search_path = '' as $$
begin
  if p_lease_seconds<60 or p_lease_seconds>300 then
    raise exception 'invalid_lease' using errcode='22023'; end if;
  update public.jobs set lease_expires_at=now()+make_interval(secs=>p_lease_seconds)
    where id=p_job_id and type='engagement_process' and status='running'
      and lease_token=p_lease_token and lease_expires_at>now();
  if not found then raise exception 'job_lease_lost' using errcode='P0002'; end if;
end; $$;

create function public.complete_engagement_process_job(p_job_id uuid,p_lease_token uuid)
returns void language plpgsql set search_path = '' as $$
declare v_source uuid;
begin
  select engagement_source_message_id into v_source from public.jobs
    where id=p_job_id and type='engagement_process' and status='running'
      and lease_token=p_lease_token and lease_expires_at>now() for update;
  if not found then raise exception 'job_lease_lost' using errcode='P0002'; end if;
  if not exists(select 1 from public.engagement_decisions where source_message_id=v_source) then
    raise exception 'decision_missing' using errcode='P0001'; end if;
  update public.jobs set status='succeeded',finished_at=now(),lease_token=null,
    lease_expires_at=null,last_error_code=null where id=p_job_id;
end; $$;

create function public.fail_engagement_process_job(
  p_job_id uuid,p_lease_token uuid,p_code text,p_permanent boolean default false
) returns void language plpgsql set search_path = '' as $$
declare v_job public.jobs%rowtype;
begin
  select * into v_job from public.jobs where id=p_job_id and type='engagement_process'
    and status='running' and lease_token=p_lease_token and lease_expires_at>now()
    for update;
  if not found then raise exception 'job_lease_lost' using errcode='P0002'; end if;
  update public.jobs set
    status=case when p_permanent or attempts>=max_attempts then 'failed' else 'queued' end,
    run_at=now()+make_interval(secs=>least(300,5*power(2,attempts-1))::integer),
    finished_at=case when p_permanent or attempts>=max_attempts then now() else null end,
    lease_token=null,lease_expires_at=null,last_error_code=left(coalesce(p_code,'PROCESSING_FAILED'),80)
    where id=p_job_id;
end; $$;

revoke all on function public.claim_engagement_process_job(integer),
  public.prepare_engagement_process_job(uuid,uuid),
  public.apply_engagement_decision_for_job(uuid,uuid,uuid,uuid,bigint,text,text[],text,timestamptz,uuid,text,text),
  public.renew_engagement_process_lease(uuid,uuid,integer),
  public.complete_engagement_process_job(uuid,uuid),
  public.fail_engagement_process_job(uuid,uuid,text,boolean)
  from public,anon,authenticated;
grant execute on function public.claim_engagement_process_job(integer),
  public.prepare_engagement_process_job(uuid,uuid),
  public.apply_engagement_decision_for_job(uuid,uuid,uuid,uuid,bigint,text,text[],text,timestamptz,uuid,text,text),
  public.renew_engagement_process_lease(uuid,uuid,integer),
  public.complete_engagement_process_job(uuid,uuid),
  public.fail_engagement_process_job(uuid,uuid,text,boolean)
  to service_role;
