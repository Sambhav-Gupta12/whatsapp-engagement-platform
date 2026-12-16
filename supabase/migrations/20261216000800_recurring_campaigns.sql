-- Phase 7.5I: bounded daily recurrence using the existing campaign/job tables.
create table public.recurring_campaigns (
  id uuid primary key default gen_random_uuid(),
  name text not null check(length(btrim(name)) between 1 and 120),
  status text not null default 'active' check(status in ('active','paused','disabled')),
  segment_id uuid not null references public.segments(id),
  template_id uuid not null references public.whatsapp_templates(id),
  parameter_map jsonb not null default '{}'::jsonb check(jsonb_typeof(parameter_map)='object'),
  relevance_topic text,
  daily_time time not null,
  timezone text not null,
  max_recipients integer not null default 500 check(max_recipients between 1 and 5000),
  start_date date,
  end_date date,
  next_run_at timestamptz not null,
  last_run_at timestamptz,
  created_by uuid not null references public.staff_profiles(user_id),
  updated_by uuid not null references public.staff_profiles(user_id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version bigint not null default 1,
  check(end_date is null or start_date is null or end_date>=start_date)
);
create index recurring_campaigns_due_idx on public.recurring_campaigns(next_run_at,id)
  where status='active';
alter table public.recurring_campaigns enable row level security;
revoke all on public.recurring_campaigns from public,anon,authenticated;
grant select on public.recurring_campaigns to service_role;
create table public.recurring_run_events(
  id uuid primary key default gen_random_uuid(),
  recurring_campaign_id uuid not null references public.recurring_campaigns(id),
  local_date date not null,
  outcome text not null check(outcome in ('generated','missed','skipped')),
  reason_code text,
  campaign_id uuid references public.campaigns(id),
  created_at timestamptz not null default now(),
  unique(recurring_campaign_id,local_date)
);
alter table public.recurring_run_events enable row level security;
revoke all on public.recurring_run_events from public,anon,authenticated;
grant select on public.recurring_run_events to service_role;

alter table public.campaigns add column recurring_campaign_id uuid references public.recurring_campaigns(id),
  add column occurrence_local_date date,
  add column recurrence_outcome_code text,
  add constraint campaigns_recurrence_pair_check check(
    (recurring_campaign_id is null)=(occurrence_local_date is null));
create unique index campaigns_recurring_day_unique
  on public.campaigns(recurring_campaign_id,occurrence_local_date)
  where recurring_campaign_id is not null;
create index campaigns_recurring_history_idx
  on public.campaigns(recurring_campaign_id,occurrence_local_date desc)
  where recurring_campaign_id is not null;

create function app_private.next_recurring_run(p_timezone text,p_time time,p_start date,
  p_after timestamptz) returns timestamptz language plpgsql stable set search_path='' as $$
declare v_date date; v_local timestamp; v_candidate timestamptz;
begin
  if not exists(select 1 from pg_timezone_names where name=p_timezone) then
    raise exception 'invalid_timezone' using errcode='P0001'; end if;
  v_date:=greatest(coalesce(p_start,(p_after at time zone p_timezone)::date),
    (p_after at time zone p_timezone)::date);
  for i in 0..367 loop
    v_local:=(v_date+i)+p_time;
    v_candidate:=v_local at time zone p_timezone;
    if v_candidate>p_after and (v_candidate at time zone p_timezone)=v_local then
      return v_candidate; end if;
  end loop;
  raise exception 'recurrence_unavailable' using errcode='P0001';
end; $$;
revoke all on function app_private.next_recurring_run(text,time,date,timestamptz)
  from public,anon,authenticated,service_role;

create function public.save_recurring_campaign(p_id uuid,p_name text,p_segment_id uuid,
  p_template_id uuid,p_parameter_map jsonb,p_relevance_topic text,p_daily_time time,
  p_timezone text,p_max_recipients integer,p_start_date date,p_end_date date,
  p_actor uuid,p_expected_version bigint default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_config public.recurring_campaigns%rowtype; v_required integer;
  v_key text; v_value text;
begin
  if not exists(select 1 from public.staff_profiles where user_id=p_actor
    and status='active' and role='admin') or length(btrim(coalesce(p_name,''))) not between 1 and 120
    or p_max_recipients not between 1 and 5000 or p_daily_time is null
    or (p_end_date is not null and p_start_date is not null and p_end_date<p_start_date)
    or (p_relevance_topic is not null and (length(btrim(p_relevance_topic)) not between 2 and 80
      or p_relevance_topic !~ '^[[:alnum:] _-]+$'))
    or jsonb_typeof(p_parameter_map)<>'object'
    or not exists(select 1 from public.segments where id=p_segment_id and status='active')
    or not exists(select 1 from public.whatsapp_templates where id=p_template_id
      and category='marketing' and approval_status='approved') then
    raise exception 'invalid_recurring_campaign' using errcode='P0001'; end if;
  if exists(select 1 from public.whatsapp_templates t,
      jsonb_array_elements(t.components) component where t.id=p_template_id
      and upper(component->>'type')<>'BODY'
      and component::text ~ '\{\{[0-9]+\}\}') then
    raise exception 'unsupported_template_parameters' using errcode='P0001'; end if;
  select coalesce(max((hit)[1]::integer),0) into v_required
    from public.whatsapp_templates t,
      jsonb_array_elements(t.components) component,
      regexp_matches(component::text,'\{\{([0-9]+)\}\}','g') hit
    where t.id=p_template_id;
  if (select count(*) from jsonb_object_keys(p_parameter_map))<>v_required then
    raise exception 'parameter_count_mismatch' using errcode='P0001'; end if;
  for v_key,v_value in select key,value from jsonb_each_text(p_parameter_map) loop
    if v_key !~ '^[1-9][0-9]*$' or v_key::integer>v_required or
      v_value not in ('display_name','phone_e164','current_interest','current_requirement') then
      raise exception 'invalid_parameter_map' using errcode='P0001'; end if;
  end loop;
  if p_id is null then
    insert into public.recurring_campaigns(name,segment_id,template_id,parameter_map,
      relevance_topic,daily_time,timezone,max_recipients,start_date,end_date,
      next_run_at,created_by,updated_by)
    values(p_name,p_segment_id,p_template_id,p_parameter_map,
      nullif(lower(btrim(p_relevance_topic)),''),p_daily_time,p_timezone,p_max_recipients,
      p_start_date,p_end_date,
      app_private.next_recurring_run(p_timezone,p_daily_time,p_start_date,now()-interval '1 second'),
      p_actor,p_actor) returning * into v_config;
  else
    select * into v_config from public.recurring_campaigns where id=p_id for update;
    if not found or v_config.version<>p_expected_version or v_config.status='disabled' then
      raise exception 'recurring_conflict' using errcode='P0001'; end if;
    update public.recurring_campaigns set name=p_name,segment_id=p_segment_id,
      template_id=p_template_id,parameter_map=p_parameter_map,
      relevance_topic=nullif(lower(btrim(p_relevance_topic)),''),daily_time=p_daily_time,
      timezone=p_timezone,max_recipients=p_max_recipients,start_date=p_start_date,
      end_date=p_end_date,next_run_at=app_private.next_recurring_run(
        p_timezone,p_daily_time,p_start_date,now()-interval '1 second'),
      updated_by=p_actor,updated_at=now(),version=version+1 where id=p_id returning * into v_config;
  end if;
  return to_jsonb(v_config);
end; $$;

create function public.change_recurring_campaign_status(p_id uuid,p_action text,
  p_actor uuid,p_expected_version bigint) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v_config public.recurring_campaigns%rowtype;
begin
  if not exists(select 1 from public.staff_profiles where user_id=p_actor
      and status='active' and role='admin') then raise exception 'admin_required' using errcode='P0001'; end if;
  select * into v_config from public.recurring_campaigns where id=p_id for update;
  if not found then raise exception 'recurring_not_found' using errcode='P0002'; end if;
  if v_config.version<>p_expected_version or not (
    (p_action='pause' and v_config.status='active') or
    (p_action='resume' and v_config.status='paused') or
    (p_action='disable' and v_config.status in ('active','paused'))) then
    raise exception 'recurring_conflict' using errcode='P0001'; end if;
  update public.recurring_campaigns set status=case p_action when 'pause' then 'paused'
      when 'resume' then 'active' else 'disabled' end,
    next_run_at=case when p_action='resume' then
      app_private.next_recurring_run(timezone,daily_time,start_date,now()-interval '1 second')
      else next_run_at end,
    updated_by=p_actor,updated_at=now(),version=version+1 where id=p_id returning * into v_config;
  return to_jsonb(v_config);
end; $$;

create function public.generate_due_recurring_campaign(p_mode text,p_phone_number_id text,
  p_business_account_id text,p_at timestamptz default now())
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_config public.recurring_campaigns%rowtype; v_campaign uuid; v_local_date date;
  v_next timestamptz; v_count integer:=0; v_capacity integer; v_customer record;
  v_policy jsonb; v_recipient uuid;
begin
  if p_mode not in ('mock','live') or nullif(btrim(p_phone_number_id),'') is null then
    raise exception 'invalid_worker_configuration' using errcode='P0001'; end if;
  select * into v_config from public.recurring_campaigns where status='active'
    and next_run_at<=p_at order by next_run_at,id for update skip locked limit 1;
  if not found then return null; end if;
  v_local_date:=(v_config.next_run_at at time zone v_config.timezone)::date;
  v_next:=app_private.next_recurring_run(v_config.timezone,v_config.daily_time,
    v_local_date+1,v_config.next_run_at);
  update public.recurring_campaigns set next_run_at=v_next,last_run_at=p_at,
    status=case when end_date is not null and (v_next at time zone timezone)::date>end_date
      then 'disabled' else status end where id=v_config.id;
  -- One bounded catch-up window. Older missed days are recorded as skipped,
  -- and never replayed in a burst after worker downtime.
  if p_at-v_config.next_run_at>interval '2 hours' or
    (v_config.end_date is not null and v_local_date>v_config.end_date) then
    update public.recurring_campaigns set next_run_at=app_private.next_recurring_run(
      timezone,daily_time,(p_at at time zone timezone)::date,p_at)
      where id=v_config.id;
    insert into public.recurring_run_events(recurring_campaign_id,local_date,outcome,reason_code)
      values(v_config.id,v_local_date,'missed','MISSED_WINDOW')
      on conflict(recurring_campaign_id,local_date) do nothing;
    return jsonb_build_object('action','missed','recurringId',v_config.id,
      'localDate',v_local_date,'reason','MISSED_WINDOW'); end if;
  if not exists(select 1 from public.whatsapp_templates where id=v_config.template_id
    and approval_status='approved' and category='marketing'
    and (p_business_account_id is null or business_account_id=p_business_account_id))
    or exists(select 1 from public.whatsapp_templates t,
      jsonb_array_elements(t.components) component where t.id=v_config.template_id
      and upper(component->>'type')<>'BODY'
      and component::text ~ '\{\{[0-9]+\}\}')
    or not exists(select 1 from public.segments where id=v_config.segment_id and status='active') then
    insert into public.recurring_run_events(recurring_campaign_id,local_date,outcome,reason_code)
      values(v_config.id,v_local_date,'skipped','CONFIGURATION_INELIGIBLE')
      on conflict(recurring_campaign_id,local_date) do nothing;
    return jsonb_build_object('action','skipped','recurringId',v_config.id,
      'localDate',v_local_date,'reason','CONFIGURATION_INELIGIBLE'); end if;
  perform pg_advisory_xact_lock(91004501);
  select least(v_config.max_recipients,
    greatest(0,s.operational_daily_cap-(select count(*) from public.messages
      where direction='outbound' and created_at>=date_trunc('day',p_at at time zone 'UTC') at time zone 'UTC')),
    greatest(0,s.proactive_daily_cap-(select count(*) from public.messages
      where direction='outbound' and communication_purpose in ('promotion','follow_up')
        and created_at>=date_trunc('day',p_at at time zone 'UTC') at time zone 'UTC')))
    into v_capacity from public.communication_policy_settings s where singleton=true;
  insert into public.campaigns(name,segment_id,template_id,parameter_map,created_by,
    relevance_topic,status,scheduled_at,phone_number_id,business_account_id,send_mode,
    recurring_campaign_id,occurrence_local_date)
  values(v_config.name||' '||v_local_date::text,v_config.segment_id,v_config.template_id,
    v_config.parameter_map,v_config.created_by,v_config.relevance_topic,'scheduled',p_at,
    p_phone_number_id,p_business_account_id,p_mode,v_config.id,v_local_date)
  on conflict(recurring_campaign_id,occurrence_local_date) where recurring_campaign_id is not null
    do nothing returning id into v_campaign;
  if v_campaign is null then return jsonb_build_object('action','already_generated',
    'recurringId',v_config.id,'localDate',v_local_date); end if;
  for v_customer in
    select c.id from public.segment_customers sc join public.customers c on c.id=sc.customer_id
    left join lateral (select max(m.created_at) last_contact from public.messages m
      where m.customer_id=c.id and m.direction='outbound') recent on true
    where sc.segment_id=v_config.segment_id and c.status='active'
      and ((p_mode='mock' and c.is_test) or (p_mode='live' and not c.is_test))
    order by recent.last_contact nulls first,c.id
  loop
    exit when v_count>=v_capacity;
    if app_private.campaign_memory_reason(v_customer.id,v_config.relevance_topic,
      v_config.template_id) is not null then continue; end if;
    v_policy:=app_private.evaluate_communication_policy(v_customer.id,null,p_mode,
      'promotion',v_config.template_id,p_phone_number_id,null,p_business_account_id,p_at);
    if v_policy->>'decision'<>'allowed' then continue; end if;
    insert into public.campaign_recipients(campaign_id,customer_id,template_parameters)
      values(v_campaign,v_customer.id,v_config.parameter_map) returning id into v_recipient;
    insert into public.jobs(type,idempotency_key,payload,run_at,max_attempts)
      values('campaign_send','campaign:'||v_recipient::text,
        jsonb_build_object('recipient_id',v_recipient),p_at,5);
    v_count:=v_count+1;
  end loop;
  if v_count=0 then update public.campaigns set status='completed',finished_at=p_at,
    recurrence_outcome_code='NO_ELIGIBLE_RECIPIENTS' where id=v_campaign; end if;
  insert into public.recurring_run_events(recurring_campaign_id,local_date,outcome,
    reason_code,campaign_id) values(v_config.id,v_local_date,'generated',
    case when v_count=0 then 'NO_ELIGIBLE_RECIPIENTS' else null end,v_campaign)
    on conflict(recurring_campaign_id,local_date) do nothing;
  return jsonb_build_object('action','generated','campaignId',v_campaign,
    'recurringId',v_config.id,'localDate',v_local_date,'recipientCount',v_count);
end; $$;

revoke all on function public.save_recurring_campaign(uuid,text,uuid,uuid,jsonb,text,time,text,integer,date,date,uuid,bigint),
  public.change_recurring_campaign_status(uuid,text,uuid,bigint),
  public.generate_due_recurring_campaign(text,text,text,timestamptz)
  from public,anon,authenticated;
grant execute on function public.save_recurring_campaign(uuid,text,uuid,uuid,jsonb,text,time,text,integer,date,date,uuid,bigint),
  public.change_recurring_campaign_status(uuid,text,uuid,bigint),
  public.generate_due_recurring_campaign(text,text,text,timestamptz) to service_role;

-- Safe structured-memory parameters are resolved at reservation, not schedule time.
create or replace function public.save_campaign(p_id uuid,p_name text,p_segment_id uuid,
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
      v_value not in ('display_name','phone_e164','current_interest','current_requirement') then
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
create or replace function public.prepare_campaign_send(p_job_id uuid,p_lease_token uuid,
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
      when 'phone_e164' then v_customer.phone_e164
      when 'current_interest' then (select m.subject from public.customer_memories m
        where m.customer_id=v_customer.id and m.kind='interest' and m.status='active'
          and m.polarity='positive' and (m.expires_at is null or m.expires_at>now())
          and (v_campaign.relevance_topic is null or m.subject=lower(btrim(v_campaign.relevance_topic)))
          and length(m.subject) between 2 and 80 and m.subject ~ '^[[:alnum:] _-]+$'
        order by m.observed_at desc,m.id desc limit 1)
      when 'current_requirement' then (select m.subject from public.customer_memories m
        where m.customer_id=v_customer.id and m.kind='requirement' and m.status='active'
          and m.polarity='positive' and (m.expires_at is null or m.expires_at>now())
          and length(m.subject) between 2 and 80 and m.subject ~ '^[[:alnum:] _-]+$'
        order by m.observed_at desc,m.id desc limit 1) end;
    if nullif(btrim(v_value),'') is null then
      update public.campaign_recipients set status='skipped',outcome_code='PERSONALIZATION_UNAVAILABLE' where id=v_rec.id;
      update public.jobs set status='succeeded',finished_at=now(),lease_token=null,lease_expires_at=null,
        last_error_code='PERSONALIZATION_UNAVAILABLE' where id=v_job.id;
      return jsonb_build_object('action','skipped','reason','PERSONALIZATION_UNAVAILABLE');
    end if;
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

