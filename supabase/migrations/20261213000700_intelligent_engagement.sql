-- Phase 7: evidence-backed memory, auditable decisions, and safe follow-up dispatch.
alter table public.customer_memories drop constraint customer_memories_kind_check;
alter table public.customer_memories add constraint customer_memories_kind_check
  check (kind in ('preference','commitment','fact','interest','requirement','budget',
    'follow_up_time','summary','interaction'));
alter table public.customer_memories add constraint customer_memories_id_customer_unique
  unique(id,customer_id);

create table public.customer_memory_sources (
  memory_id uuid not null,
  customer_id uuid not null references public.customers(id),
  message_id uuid not null,
  primary key(memory_id,message_id),
  foreign key(memory_id,customer_id) references public.customer_memories(id,customer_id) on delete cascade,
  foreign key(message_id,customer_id) references public.messages(id,customer_id)
);
create index customer_memory_sources_message_idx on public.customer_memory_sources(message_id);

create table public.engagement_decisions (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id),
  customer_id uuid not null references public.customers(id),
  source_message_id uuid not null,
  action text not null check (action in ('reply','clarify','follow_up','handoff','none')),
  reason_codes text[] not null check (cardinality(reason_codes)>0),
  status text not null default 'planned' check (status in ('planned','scheduled','handed_off','cancelled')),
  proposed_text text,
  requested_at timestamptz,
  follow_up_id uuid references public.follow_ups(id),
  handoff_id uuid references public.conversation_handoffs(id),
  created_at timestamptz not null default now(),
  unique(source_message_id),
  foreign key(conversation_id,customer_id) references public.conversations(id,customer_id),
  foreign key(source_message_id,customer_id) references public.messages(id,customer_id),
  check ((action='follow_up')=(requested_at is not null)),
  check (proposed_text is null or char_length(proposed_text)<=1200)
);
create index engagement_decisions_customer_idx on public.engagement_decisions(customer_id,created_at desc);

alter table public.follow_ups add column engagement_source_message_id uuid references public.messages(id);
alter table public.follow_ups add constraint follow_ups_engagement_source_customer_fk
  foreign key(engagement_source_message_id,customer_id) references public.messages(id,customer_id);
alter table public.follow_ups add column engagement_template_id uuid references public.whatsapp_templates(id);
alter table public.follow_ups add column engagement_phone_number_id text;
alter table public.follow_ups add column engagement_context text
  check (engagement_context is null or char_length(engagement_context)<=300);
create unique index follow_ups_engagement_source_idx on public.follow_ups(engagement_source_message_id)
  where engagement_source_message_id is not null;

alter table public.campaigns add column relevance_topic text;
alter table public.campaigns add constraint campaigns_relevance_topic_check
  check (relevance_topic is null or (char_length(relevance_topic) between 2 and 80));

alter table public.customer_memory_sources enable row level security;
alter table public.engagement_decisions enable row level security;
revoke all on public.customer_memory_sources,public.engagement_decisions from public,anon,authenticated,service_role;
grant select,insert,update on public.engagement_decisions to service_role;
grant select,insert on public.customer_memory_sources to service_role;

-- The decision is applied only to the same latest inbound message and conversation version
-- that the interpreter saw. All policy-sensitive state changes happen under this lock.
create function public.apply_engagement_decision(
  p_conversation_id uuid,p_source_message_id uuid,p_expected_version bigint,
  p_action text,p_reason_codes text[],p_proposed_text text,p_requested_at timestamptz,
  p_template_id uuid,p_mode text,p_business_account_id text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_conversation public.conversations%rowtype; v_customer public.customers%rowtype;
  v_latest uuid; v_consent text; v_decision public.engagement_decisions%rowtype;
  v_follow_up uuid; v_handoff uuid; v_action text:=p_action; v_reasons text[]:=p_reason_codes;
begin
  if p_action not in ('reply','clarify','follow_up','handoff','none')
    or cardinality(p_reason_codes)<1 or p_mode not in ('mock','live') then
    raise exception 'invalid_decision' using errcode='22023'; end if;
  select * into v_conversation from public.conversations where id=p_conversation_id for update;
  if not found then raise exception 'conversation_not_found' using errcode='P0002'; end if;
  select * into v_decision from public.engagement_decisions where source_message_id=p_source_message_id;
  if found then return to_jsonb(v_decision); end if;
  if v_conversation.version<>p_expected_version then
    raise exception 'version_conflict' using errcode='P0001'; end if;
  select id into v_latest from public.messages where conversation_id=p_conversation_id
    and direction='inbound' order by created_at desc,id desc limit 1;
  if v_latest is distinct from p_source_message_id then
    raise exception 'stale_message' using errcode='P0001'; end if;
  select * into v_customer from public.customers where id=v_conversation.customer_id for update;
  select decision into v_consent from public.communication_consent_events
    where customer_id=v_customer.id and channel='whatsapp' and occurred_at<=now()
    order by occurred_at desc,id desc limit 1;
  if v_conversation.automation_mode='human' then
    v_action:='none'; v_reasons:=array_append(v_reasons,'HUMAN_TAKEOVER');
  elsif v_action<>'handoff' and (v_customer.status<>'active' or (p_mode='mock' and not v_customer.is_test)
      or (p_mode='live' and v_customer.is_test)) then
    v_action:='none'; v_reasons:=array_append(v_reasons,'CUSTOMER_INELIGIBLE');
  elsif v_action<>'handoff' and v_consent is distinct from 'granted' then
    v_action:='none'; v_reasons:=array_append(v_reasons,'CONSENT_REQUIRED');
  end if;
  if v_action='follow_up' and (p_requested_at is null or p_requested_at<=now()) then
    raise exception 'invalid_follow_up_time' using errcode='22023'; end if;
  if v_action='handoff' then
    update public.conversations set automation_mode='human',version=version+1
      where id=p_conversation_id and automation_mode='auto';
    insert into public.conversation_handoffs(conversation_id,reason,summary)
      values(p_conversation_id,coalesce(v_reasons[1],'ENGAGEMENT_HANDOFF'),
        left(coalesce(nullif(btrim(p_proposed_text),''),'Customer needs an agent.'),2000))
      on conflict(conversation_id) where closed_at is null do nothing
      returning id into v_handoff;
    if v_handoff is null then select id into v_handoff from public.conversation_handoffs
      where conversation_id=p_conversation_id and closed_at is null; end if;
  elsif v_action='follow_up' then
    if p_template_id is null or not exists(select 1 from public.whatsapp_templates
      where id=p_template_id and approval_status='approved' and category='utility'
        and (p_business_account_id is null or business_account_id=p_business_account_id)
        and not exists(select 1 from jsonb_array_elements(components) component
          where upper(component->>'type')<>'BODY' and component::text ~ '\{\{[0-9]+\}\}')) then
      raise exception 'approved_utility_template_required' using errcode='P0001'; end if;
    insert into public.follow_ups(customer_id,reason,due_at,engagement_source_message_id,
      engagement_template_id,engagement_phone_number_id,engagement_context)
      values(v_customer.id,'ENGAGEMENT_FOLLOW_UP',p_requested_at,p_source_message_id,
        p_template_id,v_conversation.business_phone_number_id,left(p_proposed_text,300))
      returning id into v_follow_up;
    insert into public.jobs(type,idempotency_key,payload,follow_up_id,run_at,max_attempts)
      values('engagement_follow_up','engagement-follow-up:'||v_follow_up::text,
        jsonb_build_object('mode',p_mode,'business_account_id',p_business_account_id),
        v_follow_up,p_requested_at,5);
  end if;
  insert into public.engagement_decisions(conversation_id,customer_id,source_message_id,
    action,reason_codes,status,proposed_text,requested_at,follow_up_id,handoff_id)
    values(p_conversation_id,v_customer.id,p_source_message_id,v_action,v_reasons,
      case when v_action='follow_up' then 'scheduled' when v_action='handoff' then 'handed_off' else 'planned' end,
      case when v_action in ('reply','clarify','handoff') then p_proposed_text else null end,
      case when v_action='follow_up' then p_requested_at else null end,v_follow_up,v_handoff)
    returning * into v_decision;
  return to_jsonb(v_decision);
end; $$;

revoke all on function public.apply_engagement_decision(uuid,uuid,bigint,text,text[],text,timestamptz,uuid,text,text)
  from public,anon,authenticated;
grant execute on function public.apply_engagement_decision(uuid,uuid,bigint,text,text[],text,timestamptz,uuid,text,text)
  to service_role;

-- Any new customer message invalidates a pending automated follow-up. A staff member
-- can still create a fresh CRM follow-up after reviewing the new conversation.
create function app_private.cancel_stale_engagement_followups() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.direction='inbound' then
    update public.follow_ups set status='cancelled',finished_at=now(),version=version+1
      where customer_id=new.customer_id and status='scheduled'
        and engagement_source_message_id is not null
        and engagement_source_message_id<>new.id;
    update public.jobs set status='cancelled',finished_at=now(),lease_token=null,
      lease_expires_at=null,last_error_code='CUSTOMER_REPLIED'
      where type='engagement_follow_up' and status='queued' and follow_up_id in
        (select id from public.follow_ups where customer_id=new.customer_id
          and status='cancelled' and engagement_source_message_id is not null);
  end if;
  return new;
end; $$;
revoke all on function app_private.cancel_stale_engagement_followups() from public,anon,authenticated,service_role;
create trigger cancel_stale_engagement_followups_after_insert
after insert on public.messages for each row execute function app_private.cancel_stale_engagement_followups();

create function app_private.cancel_pending_engagement_for_customer(p_customer_id uuid,p_code text)
returns void language plpgsql set search_path = '' as $$
begin
  update public.follow_ups set status='cancelled',finished_at=now(),version=version+1
    where customer_id=p_customer_id and status='scheduled'
      and engagement_source_message_id is not null;
  update public.jobs set status='cancelled',finished_at=now(),lease_token=null,
    lease_expires_at=null,last_error_code=p_code
    where type='engagement_follow_up' and status='queued' and follow_up_id in
      (select id from public.follow_ups where customer_id=p_customer_id
        and status='cancelled' and engagement_source_message_id is not null);
end; $$;
revoke all on function app_private.cancel_pending_engagement_for_customer(uuid,text)
  from public,anon,authenticated,service_role;

create function app_private.cancel_engagement_on_consent() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.decision='revoked' and new.occurred_at<=now() then
    perform app_private.cancel_pending_engagement_for_customer(new.customer_id,'CONSENT_REVOKED');
  end if;
  return new;
end; $$;
revoke all on function app_private.cancel_engagement_on_consent() from public,anon,authenticated,service_role;
create trigger cancel_engagement_on_consent_after_insert
after insert on public.communication_consent_events for each row
execute function app_private.cancel_engagement_on_consent();

create function app_private.cancel_engagement_on_human() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.automation_mode='human' and old.automation_mode<>'human' then
    perform app_private.cancel_pending_engagement_for_customer(new.customer_id,'HUMAN_TAKEOVER');
  end if;
  return new;
end; $$;
revoke all on function app_private.cancel_engagement_on_human() from public,anon,authenticated,service_role;
create trigger cancel_engagement_on_human_after_update
after update of automation_mode on public.conversations for each row
execute function app_private.cancel_engagement_on_human();

create function app_private.cancel_engagement_on_terminal_lead() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status in ('converted','lost') and old.status not in ('converted','lost') then
    perform app_private.cancel_pending_engagement_for_customer(new.customer_id,'LEAD_TERMINAL');
  end if;
  return new;
end; $$;
revoke all on function app_private.cancel_engagement_on_terminal_lead() from public,anon,authenticated,service_role;
create trigger cancel_engagement_on_terminal_lead_after_update
after update of status on public.leads for each row
execute function app_private.cancel_engagement_on_terminal_lead();

create function public.claim_engagement_follow_up_job(p_lease_seconds integer default 60)
returns jsonb language plpgsql set search_path = '' as $$
declare v_job public.jobs%rowtype;
begin
  if p_lease_seconds<15 or p_lease_seconds>300 then
    raise exception 'invalid_lease' using errcode='22023'; end if;
  with exhausted as (update public.jobs set status='failed',finished_at=now(),lease_token=null,
    lease_expires_at=null,last_error_code='LEASE_EXHAUSTED'
    where type='engagement_follow_up' and status='running'
      and lease_expires_at<now() and attempts>=max_attempts returning follow_up_id)
  update public.follow_ups f set status='skipped',finished_at=now(),version=version+1
    from exhausted e where f.id=e.follow_up_id and f.status='scheduled';
  select * into v_job from public.jobs where type='engagement_follow_up'
    and attempts<max_attempts and ((status='queued' and run_at<=now())
      or (status='running' and lease_expires_at<now()))
    order by run_at,id for update skip locked limit 1;
  if not found then return null; end if;
  update public.jobs set status='running',attempts=attempts+1,lease_token=gen_random_uuid(),
    lease_expires_at=now()+make_interval(secs=>p_lease_seconds)
    where id=v_job.id returning * into v_job;
  return jsonb_build_object('job_id',v_job.id,'lease_token',v_job.lease_token);
end; $$;

create function public.prepare_engagement_follow_up(p_job_id uuid,p_lease_token uuid,
  p_daily_limit integer,p_cooldown_hours integer,p_customer_daily_cap integer default 3) returns jsonb
language plpgsql set search_path = '' as $$
declare v_job public.jobs%rowtype; v_follow_up public.follow_ups%rowtype;
  v_customer public.customers%rowtype; v_conversation public.conversations%rowtype;
  v_template public.whatsapp_templates%rowtype; v_consent text; v_reason text;
  v_message_id uuid; v_placeholders integer; v_components jsonb:='[]'::jsonb;
begin
  if p_daily_limit<1 or p_cooldown_hours<0 or p_cooldown_hours>720 or
    p_customer_daily_cap<1 then
    raise exception 'invalid_policy' using errcode='22023'; end if;
  select * into v_job from public.jobs where id=p_job_id and type='engagement_follow_up'
    and status='running' and lease_token=p_lease_token and lease_expires_at>now() for update;
  if not found then raise exception 'job_lease_lost' using errcode='P0002'; end if;
  select * into v_follow_up from public.follow_ups where id=v_job.follow_up_id for update;
  if v_follow_up.status<>'scheduled' then v_reason:='FOLLOW_UP_INACTIVE'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_follow_up.customer_id::text,0));
  perform pg_advisory_xact_lock(91004501);
  select * into v_customer from public.customers where id=v_follow_up.customer_id for update;
  select * into v_conversation from public.conversations
    where customer_id=v_customer.id and business_phone_number_id=v_follow_up.engagement_phone_number_id
    for update;
  select * into v_template from public.whatsapp_templates where id=v_follow_up.engagement_template_id;
  select decision into v_consent from public.communication_consent_events
    where customer_id=v_customer.id and channel='whatsapp' and occurred_at<=now()
    order by occurred_at desc,id desc limit 1;
  if v_reason is null and (v_customer.status<>'active' or
    (v_job.payload->>'mode'='mock' and not v_customer.is_test) or
    (v_job.payload->>'mode'='live' and v_customer.is_test) or
    v_job.payload->>'mode' not in ('mock','live')) then v_reason:='CUSTOMER_INELIGIBLE'; end if;
  if v_consent is distinct from 'granted' then v_reason:='CONSENT_REQUIRED'; end if;
  if v_reason is null and (v_conversation.automation_mode='human' or exists(
    select 1 from public.conversation_handoffs h where h.conversation_id=v_conversation.id
      and h.closed_at is null)) then v_reason:='HUMAN_TAKEOVER'; end if;
  if v_reason is null and (v_template.approval_status<>'approved' or
    v_template.category<>'utility' or (v_job.payload->>'business_account_id' is not null
      and v_template.business_account_id<>v_job.payload->>'business_account_id'))
    then v_reason:='TEMPLATE_INELIGIBLE'; end if;
  if v_reason is null and exists(select 1 from public.messages m where m.customer_id=v_customer.id
    and m.direction='inbound' and m.created_at>(select created_at from public.messages
      where id=v_follow_up.engagement_source_message_id)) then v_reason:='CUSTOMER_REPLIED'; end if;
  if v_reason is null and exists(select 1 from public.messages m where m.customer_id=v_customer.id
    and m.direction='outbound' and m.created_at>now()-make_interval(hours=>p_cooldown_hours))
    then v_reason:='COOLDOWN'; end if;
  if v_reason is null and (select count(*) from public.messages m
    where m.customer_id=v_customer.id and m.direction='outbound'
      and m.created_at>now()-interval '24 hours')>=p_customer_daily_cap
    then v_reason:='FREQUENCY_CAP'; end if;
  if v_reason is null then
    if exists(select 1 from jsonb_array_elements(v_template.components) component
      where upper(component->>'type')<>'BODY' and component::text ~ '\{\{[0-9]+\}\}')
      then v_reason:='TEMPLATE_PARAMETERS'; end if;
    select coalesce(max((hit)[1]::integer),0) into v_placeholders
      from jsonb_array_elements(v_template.components) component,
        regexp_matches(component::text,'\{\{([0-9]+)\}\}','g') hit;
    if v_placeholders>1 or (v_placeholders=1 and nullif(v_follow_up.engagement_context,'') is null)
      then v_reason:='TEMPLATE_PARAMETERS'; end if;
  end if;
  if v_reason is not null then
    update public.follow_ups set status='skipped',finished_at=now(),version=version+1
      where id=v_follow_up.id and status='scheduled';
    update public.jobs set status='succeeded',finished_at=now(),lease_token=null,
      lease_expires_at=null,last_error_code=v_reason where id=v_job.id;
    return jsonb_build_object('action','skipped','reason',v_reason);
  end if;
  if (select count(*) from public.messages where direction='outbound'
    and created_at>=date_trunc('day',now()))>=p_daily_limit then
    update public.jobs set status='queued',run_at=date_trunc('day',now())+interval '1 day',
      attempts=attempts-1,lease_token=null,lease_expires_at=null where id=v_job.id;
    return jsonb_build_object('action','deferred','reason','DAILY_CAP');
  end if;
  if v_placeholders=1 then
    v_components:=jsonb_build_array(jsonb_build_object('type','body','parameters',
      jsonb_build_array(jsonb_build_object('type','text','text',v_follow_up.engagement_context))));
  end if;
  insert into public.messages(conversation_id,customer_id,template_id,direction,sender_type,
    message_type,status,send_key,send_fingerprint,send_mode)
    values(v_conversation.id,v_customer.id,v_template.id,'outbound','system','template',
      'queued','engagement-follow-up:'||v_follow_up.id::text,v_follow_up.id::text,v_job.payload->>'mode')
    on conflict(send_key) do nothing returning id into v_message_id;
  if v_message_id is null then
    update public.follow_ups set status='skipped',finished_at=now(),version=version+1
      where id=v_follow_up.id and status='scheduled';
    update public.jobs set status='succeeded',finished_at=now(),lease_token=null,
      lease_expires_at=null,last_error_code='PREVIOUS_ATTEMPT' where id=v_job.id;
    return jsonb_build_object('action','already_reserved','reason','PREVIOUS_ATTEMPT');
  end if;
  return jsonb_build_object('action','send','message_id',v_message_id,
    'phone_e164',v_customer.phone_e164,'phone_number_id',v_conversation.business_phone_number_id,
    'template_name',v_template.name,'template_language',v_template.language_code,
    'components',v_components);
end; $$;

create function public.finish_engagement_follow_up(p_job_id uuid,p_lease_token uuid,
  p_message_id uuid,p_provider_id text,p_outcome text) returns void
language plpgsql set search_path = '' as $$
declare v_follow_up public.follow_ups%rowtype;
begin
  select f.* into v_follow_up from public.jobs j join public.follow_ups f on f.id=j.follow_up_id
    where j.id=p_job_id and j.type='engagement_follow_up';
  if not found or not exists(select 1 from public.messages where id=p_message_id
    and send_key='engagement-follow-up:'||v_follow_up.id::text) then
    raise exception 'message_not_found' using errcode='P0002'; end if;
  if p_provider_id is not null then
    perform public.complete_whatsapp_send(p_message_id,p_provider_id,null);
  elsif p_outcome='UNCERTAIN' then
    update public.messages set failure_code='UNCERTAIN' where id=p_message_id
      and status='queued' and provider_message_id is null;
  else
    perform public.complete_whatsapp_send(p_message_id,null,coalesce(p_outcome,'PROVIDER_REJECTED'));
  end if;
  update public.follow_ups set status=case when p_provider_id is not null then 'completed' else 'skipped' end,
    finished_at=now(),version=version+1 where id=v_follow_up.id
      and (status='scheduled' or (p_provider_id is not null and status in ('skipped','cancelled')));
  update public.jobs set status='succeeded',finished_at=now(),lease_token=null,
    lease_expires_at=null,last_error_code=p_outcome
    where id=p_job_id and status='running' and lease_token=p_lease_token;
end; $$;

create function public.fail_engagement_follow_up(p_job_id uuid,p_lease_token uuid,p_code text)
returns void language plpgsql set search_path = '' as $$
declare v_job public.jobs%rowtype;
begin
  select * into v_job from public.jobs where id=p_job_id and type='engagement_follow_up'
    and status='running' and lease_token=p_lease_token for update;
  if not found then raise exception 'job_lease_lost' using errcode='P0002'; end if;
  update public.jobs set status=case when attempts>=max_attempts then 'failed' else 'queued' end,
    run_at=now()+make_interval(secs=>least(3600,5*power(2,attempts-1))::integer),
    finished_at=case when attempts>=max_attempts then now() else null end,
    lease_token=null,lease_expires_at=null,last_error_code=p_code where id=p_job_id;
  if v_job.attempts>=v_job.max_attempts then
    update public.follow_ups set status='skipped',finished_at=now(),version=version+1
      where id=v_job.follow_up_id and status='scheduled';
  end if;
end; $$;
revoke all on function public.claim_engagement_follow_up_job(integer),
  public.prepare_engagement_follow_up(uuid,uuid,integer,integer,integer),
  public.finish_engagement_follow_up(uuid,uuid,uuid,text,text),
  public.fail_engagement_follow_up(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.claim_engagement_follow_up_job(integer),
  public.prepare_engagement_follow_up(uuid,uuid,integer,integer,integer),
  public.finish_engagement_follow_up(uuid,uuid,uuid,text,text),
  public.fail_engagement_follow_up(uuid,uuid,text) to service_role;

create function public.save_campaign_with_relevance(p_id uuid,p_name text,p_segment_id uuid,
  p_template_id uuid,p_parameter_map jsonb,p_actor uuid,p_relevance_topic text)
returns uuid language plpgsql set search_path = '' as $$
declare v_id uuid;
begin
  if p_relevance_topic is not null and
    (char_length(btrim(p_relevance_topic)) not between 2 and 80 or
      p_relevance_topic !~ '^[[:alnum:] _-]+$') then
    raise exception 'invalid_relevance_topic' using errcode='P0001'; end if;
  v_id:=public.save_campaign(p_id,p_name,p_segment_id,p_template_id,p_parameter_map,p_actor);
  update public.campaigns set relevance_topic=nullif(lower(btrim(p_relevance_topic)),'')
    where id=v_id and status='draft';
  return v_id;
end; $$;

create function public.prepare_campaign_send_with_engagement(p_job_id uuid,p_lease_token uuid,
  p_daily_limit integer,p_cooldown_hours integer) returns jsonb
language plpgsql set search_path = '' as $$
declare v_customer_id uuid; v_rec_id uuid; v_campaign_id uuid; v_topic text; v_reason text;
begin
  select r.customer_id,r.id,r.campaign_id,c.relevance_topic
    into v_customer_id,v_rec_id,v_campaign_id,v_topic
    from public.jobs j join public.campaign_recipients r on r.id=(j.payload->>'recipient_id')::uuid
      join public.campaigns c on c.id=r.campaign_id
    where j.id=p_job_id and j.status='running' and j.lease_token=p_lease_token
      and j.lease_expires_at>now();
  if v_customer_id is null then raise exception 'job_lease_lost' using errcode='P0002'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_customer_id::text,0));
  if exists(select 1 from public.conversation_handoffs h
      join public.conversations co on co.id=h.conversation_id
      where co.customer_id=v_customer_id and h.closed_at is null and h.reason='COMPLAINT')
    then v_reason:='UNRESOLVED_COMPLAINT';
  elsif v_topic is not null and not exists(select 1 from public.customer_preferences p
      where p.customer_id=v_customer_id and exists(select 1 from unnest(p.interests) i
        where lower(i)=v_topic))
    and not exists(select 1 from public.customer_memories m
      where m.customer_id=v_customer_id and m.status='active' and m.kind='interest'
        and lower(m.value #>> '{}')=v_topic) then v_reason:='IRRELEVANT_CAMPAIGN';
  end if;
  if v_reason is not null then
    update public.campaign_recipients set status='skipped',outcome_code=v_reason
      where id=v_rec_id and status='pending';
    update public.jobs set status='succeeded',finished_at=now(),lease_token=null,
      lease_expires_at=null where id=p_job_id and status='running' and lease_token=p_lease_token;
    if not exists(select 1 from public.campaign_recipients where campaign_id=v_campaign_id
      and status in ('pending','queued')) then
      update public.campaigns set status='completed',finished_at=now()
        where id=v_campaign_id and status in ('scheduled','running'); end if;
    return jsonb_build_object('action','skipped','reason',v_reason);
  end if;
  return public.prepare_campaign_send_with_takeover(p_job_id,p_lease_token,
    p_daily_limit,p_cooldown_hours);
end; $$;
revoke all on function public.save_campaign_with_relevance(uuid,text,uuid,uuid,jsonb,uuid,text),
  public.prepare_campaign_send_with_engagement(uuid,uuid,integer,integer)
  from public,anon,authenticated;
grant execute on function public.save_campaign_with_relevance(uuid,text,uuid,uuid,jsonb,uuid,text),
  public.prepare_campaign_send_with_engagement(uuid,uuid,integer,integer) to service_role;

create function public.preview_campaign_with_engagement(p_id uuid,p_mode text,
  p_daily_limit integer,p_cooldown_hours integer) returns jsonb
language plpgsql set search_path = '' as $$
declare v_preview jsonb; v_topic text; v_segment_id uuid; v_suppressed integer;
begin
  v_preview:=public.preview_campaign(p_id,p_mode,p_daily_limit,p_cooldown_hours);
  select relevance_topic,segment_id into v_topic,v_segment_id from public.campaigns where id=p_id;
  select count(*) into v_suppressed from public.segment_customers sc
    join public.customers c on c.id=sc.customer_id
    where sc.segment_id=v_segment_id and c.status='active'
      and ((p_mode='mock' and c.is_test) or (p_mode='live' and not c.is_test))
      and (select e.decision from public.communication_consent_events e
        where e.customer_id=c.id and e.channel='whatsapp' and e.occurred_at<=now()
        order by e.occurred_at desc,e.id desc limit 1)='granted'
      and not exists(select 1 from public.messages m where m.customer_id=c.id
        and m.direction='outbound' and m.created_at>now()-make_interval(hours=>p_cooldown_hours))
      and (exists(select 1 from public.conversation_handoffs h
        join public.conversations co on co.id=h.conversation_id
        where co.customer_id=c.id and h.closed_at is null and h.reason='COMPLAINT')
        or (v_topic is not null and not exists(select 1 from public.customer_preferences p
          where p.customer_id=c.id and exists(select 1 from unnest(p.interests) i
            where lower(i)=v_topic))
          and not exists(select 1 from public.customer_memories cm
            where cm.customer_id=c.id and cm.status='active' and cm.kind='interest'
              and lower(cm.value #>> '{}')=v_topic)));
  return v_preview || jsonb_build_object('engagementSuppressedNow',v_suppressed,
    'eligibleNow',greatest(0,(v_preview->>'eligibleNow')::integer-v_suppressed),
    'relevanceTopic',v_topic);
end; $$;
revoke all on function public.preview_campaign_with_engagement(uuid,text,integer,integer)
  from public,anon,authenticated;
grant execute on function public.preview_campaign_with_engagement(uuid,text,integer,integer)
  to service_role;
