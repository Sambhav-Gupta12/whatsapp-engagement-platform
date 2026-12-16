-- Phase 7.5C. Database defaults are authoritative for every reservation.
-- Existing worker limits may be stricter for campaigns/follow-ups.
create table public.communication_policy_settings (
  singleton boolean primary key default true check (singleton),
  default_timezone text not null default 'Asia/Kolkata',
  default_contact_days smallint[] not null default array[1,2,3,4,5,6,7]::smallint[],
  default_contact_start time not null default time '09:00',
  default_contact_end time not null default time '20:00',
  proactive_cooldown_hours integer not null default 24 check (proactive_cooldown_hours between 0 and 720),
  proactive_customer_daily_cap integer not null default 3 check (proactive_customer_daily_cap between 1 and 100),
  proactive_daily_cap integer not null default 1000 check (proactive_daily_cap between 1 and 1000000),
  operational_daily_cap integer not null default 1000 check (operational_daily_cap between 1 and 1000000),
  max_deferral_days integer not null default 30 check (max_deferral_days between 1 and 90),
  updated_at timestamptz not null default now(),
  check (default_contact_start<default_contact_end),
  check (cardinality(default_contact_days) between 1 and 7),
  check (default_contact_days<@array[1,2,3,4,5,6,7]::smallint[])
);
insert into public.communication_policy_settings(singleton) values(true);
alter table public.communication_policy_settings enable row level security;
revoke all on public.communication_policy_settings from public,anon,authenticated,service_role;
grant select on public.communication_policy_settings to service_role;

alter table public.customer_preferences
  add column contact_timezone text,
  add column contact_days smallint[],
  add column contact_start time,
  add column contact_end time,
  add column contact_updated_by uuid references public.staff_profiles(user_id),
  add column contact_updated_at timestamptz,
  add constraint customer_contact_window_check check (
    (contact_start is null and contact_end is null) or
    (contact_start is not null and contact_end is not null and contact_start<contact_end)),
  add constraint customer_contact_days_check check (
    contact_days is null or (cardinality(contact_days) between 1 and 7
      and contact_days<@array[1,2,3,4,5,6,7]::smallint[]));
alter table public.messages add column communication_purpose text
  check (communication_purpose in ('promotion','follow_up','reactive_support','human_reply'));
create index messages_purpose_capacity_idx on public.messages(send_mode,created_at,customer_id)
  where direction='outbound';

create function app_private.validate_contact_timezone() returns trigger
language plpgsql set search_path = '' as $$
declare v_zone text;
begin
  v_zone:=case when tg_table_name='customer_preferences' then to_jsonb(new)->>'contact_timezone'
    else to_jsonb(new)->>'default_timezone' end;
  if v_zone is not null and (v_zone!~'^[A-Za-z][A-Za-z0-9_+/-]*$'
    or not exists(select 1 from pg_catalog.pg_timezone_names where name=v_zone)) then
    raise exception 'INVALID_TIMEZONE' using errcode='22023';
  end if;
  return new;
end; $$;
create trigger validate_customer_contact_timezone before insert or update of contact_timezone
  on public.customer_preferences for each row
  execute function app_private.validate_contact_timezone();
create trigger validate_policy_default_timezone before insert or update of default_timezone
  on public.communication_policy_settings for each row
  execute function app_private.validate_contact_timezone();
revoke all on function app_private.validate_contact_timezone() from public,anon,authenticated,service_role;

create function public.save_customer_contact_preferences(
  p_customer_id uuid,p_timezone text,p_days smallint[],p_start time,p_end time,p_actor uuid
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_old jsonb; v_new public.customer_preferences%rowtype;
begin
  if not exists(select 1 from public.staff_profiles where user_id=p_actor
    and status='active' and role='admin') then
    raise exception 'ADMIN_REQUIRED' using errcode='P0001'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_customer_id::text,0));
  perform 1 from public.customers where id=p_customer_id for update;
  if not found then raise exception 'CUSTOMER_NOT_FOUND' using errcode='P0002'; end if;
  select jsonb_build_object('timezone',contact_timezone,'days',contact_days,
    'start',contact_start,'end',contact_end) into v_old
    from public.customer_preferences where customer_id=p_customer_id;
  insert into public.customer_preferences(customer_id,contact_timezone,contact_days,
    contact_start,contact_end,contact_updated_by,contact_updated_at)
  values(p_customer_id,p_timezone,p_days,p_start,p_end,p_actor,now())
  on conflict(customer_id) do update set contact_timezone=excluded.contact_timezone,
    contact_days=excluded.contact_days,contact_start=excluded.contact_start,
    contact_end=excluded.contact_end,contact_updated_by=excluded.contact_updated_by,
    contact_updated_at=excluded.contact_updated_at returning * into v_new;
  insert into public.customer_activities(customer_id,actor_id,activity_type,details)
    values(p_customer_id,p_actor,'preferences_updated',jsonb_build_object(
      'communication',true,'before',v_old,'after',jsonb_build_object(
        'timezone',v_new.contact_timezone,'days',v_new.contact_days,
        'start',v_new.contact_start,'end',v_new.contact_end)));
  return jsonb_build_object('timezone',v_new.contact_timezone,'days',v_new.contact_days,
    'start',v_new.contact_start,'end',v_new.contact_end,
    'updatedAt',v_new.contact_updated_at,'updatedBy',v_new.contact_updated_by);
end; $$;
revoke all on function public.save_customer_contact_preferences(uuid,text,smallint[],time,time,uuid)
  from public,anon,authenticated;
grant execute on function public.save_customer_contact_preferences(uuid,text,smallint[],time,time,uuid)
  to service_role;

create function public.get_customer_contact_preferences(p_customer_id uuid)
returns jsonb language plpgsql stable set search_path = '' as $$
declare v_row public.customer_preferences%rowtype; v_settings public.communication_policy_settings%rowtype;
begin
  perform 1 from public.customers where id=p_customer_id;
  if not found then raise exception 'CUSTOMER_NOT_FOUND' using errcode='P0002'; end if;
  select * into v_row from public.customer_preferences where customer_id=p_customer_id;
  select * into v_settings from public.communication_policy_settings where singleton=true;
  return jsonb_build_object('timezone',v_row.contact_timezone,'days',v_row.contact_days,
    'start',v_row.contact_start,'end',v_row.contact_end,
    'effectiveTimezone',coalesce(v_row.contact_timezone,v_settings.default_timezone),
    'effectiveDays',coalesce(v_row.contact_days,v_settings.default_contact_days),
    'effectiveStart',coalesce(v_row.contact_start,v_settings.default_contact_start),
    'effectiveEnd',coalesce(v_row.contact_end,v_settings.default_contact_end),
    'updatedAt',v_row.contact_updated_at,'updatedBy',v_row.contact_updated_by);
end; $$;
revoke all on function public.get_customer_contact_preferences(uuid) from public,anon,authenticated;
grant execute on function public.get_customer_contact_preferences(uuid) to service_role;

-- Returns the current instant when inside a window, or the next valid window
-- start. Overnight windows and an empty day set are deliberately rejected.
create function app_private.next_contact_at(p_customer_id uuid,p_from timestamptz)
returns timestamptz language plpgsql stable set search_path = '' as $$
declare v_settings public.communication_policy_settings%rowtype;
  v_timezone text; v_days smallint[]; v_start time; v_end time;
  v_local timestamp; v_day date; v_candidate timestamp; v_instant timestamptz;
  v_offset integer;
begin
  select * into v_settings from public.communication_policy_settings where singleton=true;
  select coalesce(p.contact_timezone,v_settings.default_timezone),
    coalesce(p.contact_days,v_settings.default_contact_days),
    coalesce(p.contact_start,v_settings.default_contact_start),
    coalesce(p.contact_end,v_settings.default_contact_end)
    into v_timezone,v_days,v_start,v_end from public.customers c
    left join public.customer_preferences p on p.customer_id=c.id where c.id=p_customer_id;
  if v_timezone is null or v_days is null or v_start is null or v_end is null then
    raise exception 'POLICY_CONFIGURATION_INVALID' using errcode='22023'; end if;
  v_local:=p_from at time zone v_timezone;
  for v_offset in 0..7 loop
    v_day:=v_local::date+v_offset;
    if extract(isodow from v_day)::smallint=any(v_days) then
      if v_offset=0 and v_local::time>=v_start and v_local::time<v_end then
        return p_from; end if;
      if v_offset>0 or v_local::time<v_start then
        v_candidate:=v_day+v_start;
        v_instant:=v_candidate at time zone v_timezone;
        if v_instant>=p_from and (v_instant at time zone v_timezone)=v_candidate then
          return v_instant; end if;
      end if;
    end if;
  end loop;
  raise exception 'CONTACT_WINDOW_UNAVAILABLE' using errcode='22023';
end; $$;
revoke all on function app_private.next_contact_at(uuid,timestamptz)
  from public,anon,authenticated,service_role;

create function app_private.evaluate_communication_policy(
  p_customer_id uuid,p_conversation_id uuid,p_mode text,p_purpose text,
  p_template_id uuid,p_phone_number_id text,p_actor uuid,p_business_account_id text,
  p_at timestamptz default now()
) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_customer public.customers%rowtype; v_conversation public.conversations%rowtype;
  v_template public.whatsapp_templates%rowtype;
  v_settings public.communication_policy_settings%rowtype;
  v_consent text; v_next timestamptz:=p_at; v_contact timestamptz;
  v_last timestamptz; v_first timestamptz; v_reason text;
  v_utc_start timestamptz;
begin
  v_utc_start:=date_trunc('day',p_at at time zone 'UTC') at time zone 'UTC';
  select * into v_settings from public.communication_policy_settings where singleton=true;
  if not found then raise exception 'POLICY_CONFIGURATION_INVALID' using errcode='22023'; end if;
  select * into v_customer from public.customers where id=p_customer_id;
  if not found then return jsonb_build_object('decision','blocked','reason','CUSTOMER_NOT_FOUND'); end if;
  if v_customer.status<>'active' then
    return jsonb_build_object('decision','blocked','reason','CUSTOMER_INELIGIBLE'); end if;
  if p_mode not in ('mock','live') or
    (p_mode='mock' and not v_customer.is_test) or
    (p_mode='live' and v_customer.is_test) then
    return jsonb_build_object('decision','blocked','reason','CUSTOMER_INELIGIBLE'); end if;
  select decision into v_consent from public.communication_consent_events
    where customer_id=p_customer_id and channel='whatsapp' and occurred_at<=p_at
    order by occurred_at desc,id desc limit 1;
  if v_consent is distinct from 'granted' then
    return jsonb_build_object('decision','blocked','reason','CONSENT_REQUIRED'); end if;
  select * into v_conversation from public.conversations where customer_id=p_customer_id
    and business_phone_number_id=p_phone_number_id
    and (p_conversation_id is null or id=p_conversation_id);
  if not found and p_conversation_id is not null then
    return jsonb_build_object('decision','blocked','reason','CONVERSATION_MISMATCH'); end if;
  if p_purpose not in ('promotion','follow_up','reactive_support','human_reply') then
    return jsonb_build_object('decision','blocked','reason','PURPOSE_UNVERIFIED'); end if;
  if p_purpose in ('promotion','follow_up') and v_conversation.automation_mode='human' then
    return jsonb_build_object('decision','blocked','reason','HUMAN_TAKEOVER'); end if;
  if p_purpose in ('reactive_support','human_reply') and
    (p_actor is null or not exists(select 1 from public.staff_profiles s
      where s.user_id=p_actor and s.status='active' and
        (v_conversation.automation_mode<>'human' or s.role='admin'
          or v_conversation.assigned_to=p_actor))) then
    return jsonb_build_object('decision','blocked','reason','HUMAN_OWNER_REQUIRED'); end if;
  if p_purpose='promotion' and exists(select 1 from public.customer_marketing_restrictions
    where customer_id=p_customer_id and status='active') then
    return jsonb_build_object('decision','blocked','reason','MARKETING_RESTRICTED'); end if;
  if p_purpose='promotion' and exists(select 1 from public.conversation_handoffs h
    join public.conversations c on c.id=h.conversation_id
    where c.customer_id=p_customer_id and h.closed_at is null and h.reason='COMPLAINT') then
    return jsonb_build_object('decision','blocked','reason','UNRESOLVED_COMPLAINT'); end if;
  if p_purpose='follow_up' and exists(select 1 from public.conversation_handoffs h
    where h.conversation_id=p_conversation_id and h.closed_at is null) then
    return jsonb_build_object('decision','blocked','reason','HUMAN_TAKEOVER'); end if;
  if p_template_id is not null then
    select * into v_template from public.whatsapp_templates where id=p_template_id;
    if not found or v_template.approval_status<>'approved' or
      btrim(v_template.language_code)='' or
      (p_business_account_id is not null and
        v_template.business_account_id<>p_business_account_id) or
      (p_purpose='promotion' and v_template.category<>'marketing') or
      (p_purpose='follow_up' and v_template.category<>'utility') then
      return jsonb_build_object('decision','blocked','reason','TEMPLATE_INELIGIBLE'); end if;
  elsif not exists(select 1 from public.messages m where m.conversation_id=p_conversation_id
    and m.direction='inbound' and m.provider_occurred_at>p_at-interval '24 hours'
    and m.provider_occurred_at<=p_at) then
    return jsonb_build_object('decision','blocked','reason','SERVICE_WINDOW_CLOSED');
  end if;
  if p_purpose in ('promotion','follow_up') then
    v_contact:=app_private.next_contact_at(p_customer_id,p_at);
    if v_contact>v_next then v_next:=v_contact; v_reason:='CONTACT_HOURS'; end if;
    select max(created_at) into v_last from public.messages
      where customer_id=p_customer_id and direction='outbound'
        and created_at>p_at-make_interval(hours=>v_settings.proactive_cooldown_hours);
    if v_last is not null and v_last+make_interval(hours=>v_settings.proactive_cooldown_hours)>v_next then
      v_next:=v_last+make_interval(hours=>v_settings.proactive_cooldown_hours);
      v_reason:='COOLDOWN'; end if;
    if (select count(*) from public.messages where customer_id=p_customer_id
      and direction='outbound' and created_at>p_at-interval '24 hours')
      >=v_settings.proactive_customer_daily_cap then
      select min(created_at)+interval '24 hours' into v_first from public.messages
        where customer_id=p_customer_id and direction='outbound'
          and created_at>p_at-interval '24 hours';
      if v_first>v_next then v_next:=v_first; v_reason:='CUSTOMER_FREQUENCY_CAP'; end if;
    end if;
    if (select count(*) from public.messages where direction='outbound'
      and (send_mode=p_mode or send_mode is null)
      and (communication_purpose in ('promotion','follow_up') or communication_purpose is null)
      and created_at>=v_utc_start)>=v_settings.proactive_daily_cap then
      if v_utc_start+interval '1 day'>v_next then
        v_next:=v_utc_start+interval '1 day'; v_reason:='PROACTIVE_DAILY_CAP'; end if;
    end if;
    v_contact:=app_private.next_contact_at(p_customer_id,v_next);
    if v_contact>v_next then v_next:=v_contact;
      if v_reason is null then v_reason:='CONTACT_HOURS'; end if; end if;
  end if;
  if (select count(*) from public.messages where direction='outbound'
    and (send_mode=p_mode or send_mode is null)
    and created_at>=v_utc_start)>=v_settings.operational_daily_cap then
    if v_utc_start+interval '1 day'>v_next then
      v_next:=v_utc_start+interval '1 day'; v_reason:='OPERATIONAL_DAILY_CAP';
      if p_purpose in ('promotion','follow_up') then
        v_next:=app_private.next_contact_at(p_customer_id,v_next); end if;
    end if;
  end if;
  if v_next>p_at then
    return jsonb_build_object('decision','deferred','reason',v_reason,'nextAt',v_next);
  end if;
  return jsonb_build_object('decision','allowed','reason','ALLOWED');
end; $$;
revoke all on function app_private.evaluate_communication_policy(uuid,uuid,text,text,uuid,text,uuid,text,timestamptz)
  from public,anon,authenticated,service_role;
grant execute on function app_private.evaluate_communication_policy(uuid,uuid,text,text,uuid,text,uuid,text,timestamptz)
  to service_role;

-- Final reservation gate. Purpose is derived from trusted message relationships,
-- the sender type, and the approved template category, never from API/AI input.
create function app_private.enforce_outbound_communication_policy() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_purpose text; v_category text; v_phone text; v_result jsonb;
  v_account text;
begin
  if new.direction<>'outbound' then return new; end if;
  if new.sender_type='agent' and not exists(select 1 from public.staff_profiles
    where user_id=new.staff_user_id and status='active') then
    raise exception 'HUMAN_OWNER_REQUIRED' using errcode='P0001'; end if;
  perform pg_advisory_xact_lock(hashtextextended(new.customer_id::text,0));
  perform pg_advisory_xact_lock(91004501);
  select business_phone_number_id into v_phone from public.conversations
    where id=new.conversation_id and customer_id=new.customer_id for update;
  select category,business_account_id into v_category,v_account
    from public.whatsapp_templates where id=new.template_id;
  if new.campaign_recipient_id is not null then v_purpose:='promotion';
  elsif new.sender_type='system' and new.send_key like 'engagement-follow-up:%' then
    v_purpose:='follow_up';
  elsif new.sender_type='agent' and v_category='marketing' then v_purpose:='promotion';
  elsif new.sender_type='agent' and new.template_id is not null then
    if exists(select 1 from public.messages m where m.conversation_id=new.conversation_id
      and m.direction='inbound' and m.provider_occurred_at>now()-interval '24 hours'
      and m.provider_occurred_at<=now()) then v_purpose:='reactive_support';
    else v_purpose:='follow_up'; end if;
  elsif new.sender_type='agent' and new.message_type='text' then
    if exists(select 1 from public.conversations where id=new.conversation_id
      and automation_mode='human') then v_purpose:='human_reply';
    else v_purpose:='reactive_support'; end if;
  else v_purpose:='unverified'; end if;
  v_result:=app_private.evaluate_communication_policy(new.customer_id,
    new.conversation_id,new.send_mode,v_purpose,new.template_id,v_phone,
    new.staff_user_id,case when new.campaign_recipient_id is not null then
      (select business_account_id from public.campaigns where id=(select campaign_id
        from public.campaign_recipients where id=new.campaign_recipient_id))
      else null end,now());
  if v_result->>'decision'<>'allowed' then
    raise exception '%',v_result->>'reason' using errcode='P0001'; end if;
  new.communication_purpose:=v_purpose;
  return new;
end; $$;
create trigger enforce_outbound_communication_policy_before_insert
before insert on public.messages for each row
execute function app_private.enforce_outbound_communication_policy();
revoke all on function app_private.enforce_outbound_communication_policy()
  from public,anon,authenticated,service_role;

-- Consent and preference changes use the same customer serialization lock as
-- reservations. An accepted provider request remains outside this transaction.
create function app_private.lock_customer_policy_change() returns trigger
language plpgsql set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.customer_id::text,0));
  return new;
end; $$;
create trigger lock_consent_policy_change before insert on public.communication_consent_events
for each row execute function app_private.lock_customer_policy_change();
revoke all on function app_private.lock_customer_policy_change()
  from public,anon,authenticated,service_role;

create function public.prepare_campaign_send_with_policy(
  p_job_id uuid,p_lease_token uuid,p_daily_limit integer,p_cooldown_hours integer
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_job public.jobs%rowtype; v_rec public.campaign_recipients%rowtype;
  v_campaign public.campaigns%rowtype; v_result jsonb; v_next timestamptz;
  v_max_days integer; v_reason text;
begin
  if p_daily_limit<1 or p_cooldown_hours<0 or p_cooldown_hours>720 then
    raise exception 'INVALID_POLICY' using errcode='22023'; end if;
  select * into v_job from public.jobs where id=p_job_id and type='campaign_send'
    and status='running' and lease_token=p_lease_token and lease_expires_at>now() for update;
  if not found then raise exception 'JOB_LEASE_LOST' using errcode='P0002'; end if;
  select * into v_rec from public.campaign_recipients
    where id=(v_job.payload->>'recipient_id')::uuid for update;
  select * into v_campaign from public.campaigns where id=v_rec.campaign_id for update;
  if v_rec.status<>'pending' or v_campaign.status='paused' then
    v_result:=public.prepare_campaign_send_with_restrictions(
      p_job_id,p_lease_token,2147483647,0);
    if v_result->>'action'='deferred' then
      return v_result||jsonb_build_object('reason','CAMPAIGN_PAUSED'); end if;
    return v_result; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_rec.customer_id::text,0));
  perform pg_advisory_xact_lock(91004501);
  v_result:=app_private.evaluate_communication_policy(v_rec.customer_id,null,
    v_campaign.send_mode,'promotion',v_campaign.template_id,v_campaign.phone_number_id,
    null,v_campaign.business_account_id,now());
  if v_result->>'decision'='blocked' then
    v_reason:=v_result->>'reason';
    update public.campaign_recipients set status='skipped',outcome_code=v_reason
      where id=v_rec.id and status='pending';
    update public.jobs set status='succeeded',finished_at=now(),lease_token=null,
      lease_expires_at=null,last_error_code=v_reason where id=p_job_id;
    if not exists(select 1 from public.campaign_recipients
      where campaign_id=v_campaign.id and status in ('pending','queued')) then
      update public.campaigns set status='completed',finished_at=now()
        where id=v_campaign.id and status in ('scheduled','running'); end if;
    return jsonb_build_object('action','skipped','reason',v_reason);
  elsif v_result->>'decision'='deferred' then
    v_reason:=v_result->>'reason'; v_next:=(v_result->>'nextAt')::timestamptz;
    select max_deferral_days into v_max_days from public.communication_policy_settings
      where singleton=true;
    if v_next>coalesce(v_campaign.scheduled_at,now())+make_interval(days=>v_max_days) then
      update public.campaign_recipients set status='skipped',outcome_code='DEFERRAL_LIMIT'
        where id=v_rec.id and status='pending';
      update public.jobs set status='succeeded',finished_at=now(),lease_token=null,
        lease_expires_at=null,last_error_code='DEFERRAL_LIMIT' where id=p_job_id;
      if not exists(select 1 from public.campaign_recipients
        where campaign_id=v_campaign.id and status in ('pending','queued')) then
        update public.campaigns set status='completed',finished_at=now()
          where id=v_campaign.id and status in ('scheduled','running'); end if;
      return jsonb_build_object('action','skipped','reason','DEFERRAL_LIMIT');
    end if;
    update public.jobs set status='queued',run_at=greatest(v_next,now()+interval '1 minute'),
      attempts=attempts-1,lease_token=null,lease_expires_at=null,last_error_code=v_reason
      where id=p_job_id;
    return jsonb_build_object('action','deferred','reason',v_reason,'nextAt',v_next);
  end if;
  v_result:=public.prepare_campaign_send_with_restrictions(
    p_job_id,p_lease_token,2147483647,0);
  if v_result->>'action'='deferred' and v_result->>'reason' is null then
    return v_result||jsonb_build_object('reason','WORKER_DAILY_CAP'); end if;
  return v_result;
end; $$;
revoke all on function public.prepare_campaign_send_with_policy(uuid,uuid,integer,integer)
  from public,anon,authenticated;
grant execute on function public.prepare_campaign_send_with_policy(uuid,uuid,integer,integer)
  to service_role;

create function public.prepare_engagement_follow_up_with_policy(
  p_job_id uuid,p_lease_token uuid,p_daily_limit integer,p_cooldown_hours integer,
  p_customer_daily_cap integer
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_job public.jobs%rowtype; v_follow_up public.follow_ups%rowtype;
  v_result jsonb; v_conversation uuid; v_next timestamptz; v_reason text;
  v_max_days integer;
begin
  if p_daily_limit<1 or p_cooldown_hours<0 or p_cooldown_hours>720
    or p_customer_daily_cap<1 then
    raise exception 'INVALID_POLICY' using errcode='22023'; end if;
  select * into v_job from public.jobs where id=p_job_id and type='engagement_follow_up'
    and status='running' and lease_token=p_lease_token and lease_expires_at>now() for update;
  if not found then raise exception 'JOB_LEASE_LOST' using errcode='P0002'; end if;
  select * into v_follow_up from public.follow_ups where id=v_job.follow_up_id for update;
  if v_follow_up.status<>'scheduled' then
    return public.prepare_engagement_follow_up(p_job_id,p_lease_token,
      2147483647,0,2147483647); end if;
  perform pg_advisory_xact_lock(hashtextextended(v_follow_up.customer_id::text,0));
  perform pg_advisory_xact_lock(91004501);
  select id into v_conversation from public.conversations
    where customer_id=v_follow_up.customer_id
      and business_phone_number_id=v_follow_up.engagement_phone_number_id;
  v_result:=app_private.evaluate_communication_policy(v_follow_up.customer_id,
    v_conversation,v_job.payload->>'mode','follow_up',v_follow_up.engagement_template_id,
    v_follow_up.engagement_phone_number_id,null,v_job.payload->>'business_account_id',now());
  if v_result->>'decision'='blocked' then
    v_reason:=v_result->>'reason';
    update public.follow_ups set status='skipped',finished_at=now(),version=version+1
      where id=v_follow_up.id and status='scheduled';
    update public.jobs set status='succeeded',finished_at=now(),lease_token=null,
      lease_expires_at=null,last_error_code=v_reason where id=p_job_id;
    return jsonb_build_object('action','skipped','reason',v_reason);
  elsif v_result->>'decision'='deferred' then
    v_reason:=v_result->>'reason'; v_next:=(v_result->>'nextAt')::timestamptz;
    select max_deferral_days into v_max_days from public.communication_policy_settings
      where singleton=true;
    if v_next>v_follow_up.due_at+make_interval(days=>v_max_days) then
      update public.follow_ups set status='skipped',finished_at=now(),version=version+1
        where id=v_follow_up.id and status='scheduled';
      update public.jobs set status='succeeded',finished_at=now(),lease_token=null,
        lease_expires_at=null,last_error_code='DEFERRAL_LIMIT' where id=p_job_id;
      return jsonb_build_object('action','skipped','reason','DEFERRAL_LIMIT');
    end if;
    update public.jobs set status='queued',run_at=greatest(v_next,now()+interval '1 minute'),
      attempts=attempts-1,lease_token=null,lease_expires_at=null,last_error_code=v_reason
      where id=p_job_id;
    return jsonb_build_object('action','deferred','reason',v_reason,'nextAt',v_next);
  end if;
  return public.prepare_engagement_follow_up(p_job_id,p_lease_token,
    2147483647,0,2147483647);
end; $$;
revoke all on function public.prepare_engagement_follow_up_with_policy(uuid,uuid,integer,integer,integer)
  from public,anon,authenticated;
grant execute on function public.prepare_engagement_follow_up_with_policy(uuid,uuid,integer,integer,integer)
  to service_role;

create function public.preview_campaign_with_policy(
  p_id uuid,p_mode text,p_daily_limit integer,p_cooldown_hours integer
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_preview jsonb; v_campaign public.campaigns%rowtype;
  v_customer record; v_result jsonb; v_reason text;
  v_eligible integer:=0; v_deferred integer:=0; v_blocked integer:=0;
begin
  if p_daily_limit<1 or p_cooldown_hours<0 or p_cooldown_hours>720 then
    raise exception 'INVALID_POLICY' using errcode='22023'; end if;
  v_preview:=public.preview_campaign_with_restrictions(
    p_id,p_mode,2147483647,0);
  select * into v_campaign from public.campaigns where id=p_id;
  for v_customer in select c.id from public.segment_customers sc
    join public.customers c on c.id=sc.customer_id
    where sc.segment_id=v_campaign.segment_id loop
    v_reason:=null;
    if exists(select 1 from public.conversation_handoffs h
      join public.conversations co on co.id=h.conversation_id
      where co.customer_id=v_customer.id and h.closed_at is null
        and h.reason='COMPLAINT') then v_reason:='UNRESOLVED_COMPLAINT';
    elsif v_campaign.relevance_topic is not null and not exists(
      select 1 from public.customer_preferences p where p.customer_id=v_customer.id
        and exists(select 1 from unnest(p.interests) i
          where lower(i)=v_campaign.relevance_topic)) and not exists(
      select 1 from public.customer_memories m where m.customer_id=v_customer.id
        and m.status='active' and m.kind='interest'
        and lower(m.value #>> '{}')=v_campaign.relevance_topic) then
      v_reason:='IRRELEVANT_CAMPAIGN';
    end if;
    if v_reason is not null then v_blocked:=v_blocked+1;
    else
      v_result:=app_private.evaluate_communication_policy(v_customer.id,null,
        p_mode,'promotion',v_campaign.template_id,v_campaign.phone_number_id,
        null,v_campaign.business_account_id,now());
      case v_result->>'decision'
        when 'allowed' then v_eligible:=v_eligible+1;
        when 'deferred' then v_deferred:=v_deferred+1;
        else v_blocked:=v_blocked+1;
      end case;
    end if;
  end loop;
  return v_preview||jsonb_build_object('eligibleNow',v_eligible,
    'deferredNow',v_deferred,'policyBlockedNow',v_blocked,
    'policyAsOf',now(),'dailyLimit',(
      select proactive_daily_cap from public.communication_policy_settings where singleton=true));
end; $$;
revoke all on function public.preview_campaign_with_policy(uuid,text,integer,integer)
  from public,anon,authenticated;
grant execute on function public.preview_campaign_with_policy(uuid,text,integer,integer)
  to service_role;

-- The API uses this account-aware direct reservation. The old contract remains
-- callable by owner-owned SQL functions but is no longer a service-role entry.
create function public.reserve_whatsapp_message_with_policy(
  p_customer_id uuid,p_phone_number_id text,p_template_id uuid,p_body text,
  p_send_key text,p_actor uuid,p_mode text,p_fingerprint text,
  p_business_account_id text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_result jsonb;
begin
  v_result:=public.reserve_whatsapp_message(p_customer_id,p_phone_number_id,
    p_template_id,p_body,p_send_key,p_actor,p_mode,p_fingerprint);
  if v_result->>'created'='true' and p_template_id is not null
    and p_business_account_id is not null and
    not exists(select 1 from public.whatsapp_templates where id=p_template_id
      and business_account_id=p_business_account_id) then
    raise exception 'TEMPLATE_INELIGIBLE' using errcode='P0001'; end if;
  return v_result;
end; $$;
revoke all on function public.reserve_whatsapp_message_with_policy(uuid,text,uuid,text,text,uuid,text,text,text)
  from public,anon,authenticated;
grant execute on function public.reserve_whatsapp_message_with_policy(uuid,text,uuid,text,text,uuid,text,text,text)
  to service_role;
revoke execute on function public.reserve_whatsapp_message(uuid,text,uuid,text,text,uuid,text,text)
  from service_role;
revoke execute on function public.prepare_campaign_send_with_restrictions(uuid,uuid,integer,integer),
  public.prepare_campaign_send_with_engagement(uuid,uuid,integer,integer),
  public.prepare_campaign_send_with_takeover(uuid,uuid,integer,integer),
  public.prepare_campaign_send(uuid,uuid,integer,integer),
  public.prepare_engagement_follow_up(uuid,uuid,integer,integer,integer),
  public.preview_campaign_with_restrictions(uuid,text,integer,integer),
  public.preview_campaign_with_engagement(uuid,text,integer,integer),
  public.preview_campaign(uuid,text,integer,integer)
  from service_role;
