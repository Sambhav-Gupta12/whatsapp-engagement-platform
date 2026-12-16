-- Phase 7.5G/H. Decisions remain the source of both durable work and CRM evidence.
alter table public.engagement_decisions add column autonomous_category text
  check(autonomous_category in ('verified_answer','greeting','clarification')),
  add column knowledge_citations jsonb not null default '[]'::jsonb
  check(jsonb_typeof(knowledge_citations)='array'),
  add column autonomous_outcome text;
alter table public.lead_activities drop constraint lead_activities_activity_type_check;
alter table public.lead_activities add constraint lead_activities_activity_type_check
  check(activity_type in ('note','status_change','intent_change','assignment','follow_up','system_evidence'));

-- Historical duplicate active leads are retained. All new inserts serialize per
-- customer; automation associates with the oldest existing active lead.
create function app_private.guard_new_active_lead() returns trigger
language plpgsql set search_path='' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.customer_id::text,47001));
  if new.status not in ('converted','lost') and exists(select 1 from public.leads
      where customer_id=new.customer_id and status not in ('converted','lost')) then
    raise exception 'active_lead_exists' using errcode='P0001'; end if;
  return new;
end; $$;
create trigger guard_new_active_lead_before_insert before insert on public.leads
  for each row execute function app_private.guard_new_active_lead();
revoke all on function app_private.guard_new_active_lead() from public,anon,authenticated,service_role;

create function app_private.record_engagement_lead(p_decision_id uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_decision public.engagement_decisions%rowtype; v_source public.messages%rowtype;
  v_lead public.leads%rowtype;
begin
  select * into v_decision from public.engagement_decisions where id=p_decision_id;
  select * into v_source from public.messages where id=v_decision.source_message_id
    and customer_id=v_decision.customer_id and direction='inbound';
  if not found or v_source.body !~* '(\mbuy\M|\mpurchase\M|\morder\M|\mkharid\w*|खरीद|\mbook\M)'
    or v_source.body ~* '(\mnot\s+(buy|purchase|order)|\mdo\s+not\s+want|\mrefund|\mcomplaint|\mif\M|\mmaybe\M)'
    then return null; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_decision.customer_id::text,47001));
  select l.id into v_lead.id from public.leads l join public.lead_activities a
    on a.lead_id=l.id where l.customer_id=v_decision.customer_id
    and a.activity_type='system_evidence'
    and a.details->>'engagement_decision_id'=v_decision.id::text limit 1;
  if found then return v_lead.id; end if;
  select * into v_lead from public.leads where customer_id=v_decision.customer_id
    and status not in ('converted','lost') order by created_at,id limit 1 for update;
  if not found then
    if exists(select 1 from public.leads where customer_id=v_decision.customer_id
      and status in ('converted','lost')) then return null; end if;
    insert into public.leads(customer_id,campaign_recipient_id,purchase_intent,
      source_message_id,engagement_decision_id,attribution_method)
    values(v_decision.customer_id,v_source.inferred_campaign_recipient_id,'medium',
      v_source.id,v_decision.id,'engagement_decision') returning * into v_lead;
  end if;
  insert into public.lead_activities(lead_id,activity_type,details)
    select v_lead.id,'system_evidence',jsonb_build_object(
      'source_message_id',v_source.id,'engagement_decision_id',v_decision.id,
      'campaign_recipient_id',v_source.inferred_campaign_recipient_id)
    where not exists(select 1 from public.lead_activities a where a.lead_id=v_lead.id
      and a.activity_type='system_evidence'
      and a.details->>'engagement_decision_id'=v_decision.id::text);
  return v_lead.id;
end; $$;
revoke all on function app_private.record_engagement_lead(uuid)
  from public,anon,authenticated,service_role;

create function public.apply_automated_lead_qualification(p_lead_id uuid,
  p_source_message_id uuid,p_intent text,p_status text,p_evidence_ids uuid[])
returns boolean language plpgsql security definer set search_path='' as $$
declare v_lead public.leads%rowtype; v_source public.messages%rowtype;
begin
  select * into v_lead from public.leads where id=p_lead_id for update;
  if not found then return false; end if;
  select * into v_source from public.messages where id=p_source_message_id
    and direction='inbound' and customer_id=v_lead.customer_id;
  if not found or v_lead.assigned_to is not null or v_lead.version<>1
    or v_lead.status<>'new' or v_lead.source_message_id<>p_source_message_id
    or not p_source_message_id=any(p_evidence_ids)
    or p_intent not in ('medium','high') or p_status not in ('new','contacted')
    or v_source.body !~* '(\mbuy\M|\mpurchase\M|\morder\M|\mkharid\w*|खरीद|\mbook\M)'
    or exists(select 1 from public.lead_activities where lead_id=p_lead_id and actor_id is not null)
    or exists(select 1 from public.messages where conversation_id=v_source.conversation_id
      and direction='inbound' and (created_at,id)>(v_source.created_at,v_source.id))
  then return false; end if;
  update public.leads set purchase_intent=p_intent,status=p_status,version=version+1
    where id=p_lead_id;
  insert into public.lead_activities(lead_id,activity_type,details)
    values(p_lead_id,'system_evidence',jsonb_build_object('source_message_id',p_source_message_id,
      'qualification',true,'intent',p_intent,'status',p_status));
  return true;
end; $$;
revoke all on function public.apply_automated_lead_qualification(uuid,uuid,text,text,uuid[])
  from public,anon,authenticated;
grant execute on function public.apply_automated_lead_qualification(uuid,uuid,text,text,uuid[])
  to service_role;

create function public.apply_engagement_decision_for_job_with_automation(
  p_job_id uuid,p_lease_token uuid,p_conversation_id uuid,p_source_message_id uuid,
  p_expected_version bigint,p_action text,p_reason_codes text[],p_proposed_text text,
  p_requested_at timestamptz,p_template_id uuid,p_mode text,p_business_account_id text,
  p_auto_enabled boolean,p_auto_category text,p_citations jsonb,p_purchase_interest boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_decision jsonb; v_id uuid; v_source public.messages%rowtype;
  v_item jsonb; v_article public.knowledge_articles%rowtype;
begin
  v_decision:=public.apply_engagement_decision_for_job(p_job_id,p_lease_token,
    p_conversation_id,p_source_message_id,p_expected_version,p_action,p_reason_codes,
    p_proposed_text,p_requested_at,p_template_id,p_mode,p_business_account_id);
  v_id:=(v_decision->>'id')::uuid;
  if coalesce(p_purchase_interest,false) then perform app_private.record_engagement_lead(v_id); end if;
  if not coalesce(p_auto_enabled,false) or v_decision->>'action' not in ('reply','clarify')
    or p_auto_category not in ('verified_answer','greeting','clarification')
    or nullif(btrim(coalesce(p_proposed_text,'')),'') is null then return v_decision; end if;
  select * into v_source from public.messages where id=p_source_message_id
    and direction='inbound' and customer_id=(v_decision->>'customer_id')::uuid;
  if not found then return v_decision; end if;
  if p_auto_category='verified_answer' then
    if jsonb_typeof(p_citations)<>'array' or jsonb_array_length(p_citations)=0 then return v_decision; end if;
    for v_item in select value from jsonb_array_elements(p_citations) loop
      select * into v_article from public.knowledge_articles where id=(v_item->>'id')::uuid
        and version=(v_item->>'version')::bigint and status='verified' for share;
      if not found then return v_decision; end if;
    end loop;
  elsif p_citations<>'[]'::jsonb then return v_decision;
  elsif p_auto_category='greeting' and
    v_source.body !~* '^\s*(hi|hello|hey|namaste|नमस्ते|नमस्कार)[!. ]*\s*$' then
    return v_decision;
  elsif p_auto_category='clarification' and (
    v_source.body !~* '(follow[ -]?up|call (me|back)|contact me|संपर्क|बात करें|kab|samay|time)'
    or p_proposed_text not in (
      'Automated assistant: What time would you like us to follow up?',
      'AI assistant: Hum aapse kis time follow up karein?',
      'स्वचालित सहायक: हम आपसे किस समय संपर्क करें?')) then
    return v_decision;
  end if;
  update public.engagement_decisions set autonomous_category=p_auto_category,
    knowledge_citations=p_citations where id=v_id;
  insert into public.jobs(type,idempotency_key,payload,max_attempts)
    values('autonomous_reply','autonomous-reply:'||v_id::text,
      jsonb_build_object('decision_id',v_id,'mode',p_mode,'conversation_version',
        (select version from public.conversations where id=p_conversation_id)),5)
    on conflict(idempotency_key) do nothing;
  return (select to_jsonb(d) from public.engagement_decisions d where d.id=v_id);
end; $$;
revoke all on function public.apply_engagement_decision_for_job_with_automation(
  uuid,uuid,uuid,uuid,bigint,text,text[],text,timestamptz,uuid,text,text,boolean,text,jsonb,boolean)
  from public,anon,authenticated;
grant execute on function public.apply_engagement_decision_for_job_with_automation(
  uuid,uuid,uuid,uuid,bigint,text,text[],text,timestamptz,uuid,text,text,boolean,text,jsonb,boolean)
  to service_role;
revoke execute on function public.apply_engagement_decision_for_job(
  uuid,uuid,uuid,uuid,bigint,text,text[],text,timestamptz,uuid,text,text)
  from service_role;

create function public.claim_autonomous_reply_job(p_lease_seconds integer default 60)
returns jsonb language plpgsql set search_path='' as $$
declare v_job public.jobs%rowtype;
begin
  update public.jobs set status='failed',finished_at=now(),lease_token=null,
    lease_expires_at=null,last_error_code='LEASE_EXHAUSTED'
    where type='autonomous_reply' and status='running' and lease_expires_at<now()
      and attempts>=max_attempts;
  select * into v_job from public.jobs where type='autonomous_reply'
    and attempts<max_attempts and ((status='queued' and run_at<=now())
      or (status='running' and lease_expires_at<now()))
    order by run_at,id for update skip locked limit 1;
  if not found then return null; end if;
  update public.jobs set status='running',attempts=attempts+1,
    lease_token=gen_random_uuid(),lease_expires_at=now()+make_interval(secs=>p_lease_seconds)
    where id=v_job.id returning * into v_job;
  return jsonb_build_object('job_id',v_job.id,'lease_token',v_job.lease_token);
end; $$;

create function public.prepare_autonomous_reply_job(p_job_id uuid,p_lease_token uuid,
  p_enabled boolean) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_job public.jobs%rowtype; v_decision public.engagement_decisions%rowtype;
  v_conversation public.conversations%rowtype; v_customer public.customers%rowtype;
  v_item jsonb; v_policy jsonb; v_message uuid; v_reason text;
begin
  select * into v_job from public.jobs where id=p_job_id and type='autonomous_reply'
    and status='running' and lease_token=p_lease_token and lease_expires_at>now() for update;
  if not found then raise exception 'job_lease_lost' using errcode='P0002'; end if;
  select * into v_decision from public.engagement_decisions
    where id=(v_job.payload->>'decision_id')::uuid;
  if not found then v_reason:='DECISION_MISSING'; end if;
  if v_reason is null then
    perform pg_advisory_xact_lock(hashtextextended(v_decision.customer_id::text,0));
    perform pg_advisory_xact_lock(91004501);
    select * into v_conversation from public.conversations where id=v_decision.conversation_id for update;
    select * into v_customer from public.customers where id=v_decision.customer_id for update;
    if exists(select 1 from public.messages where send_key='autonomous-reply:'||v_decision.id::text) then
      update public.jobs set status='succeeded',finished_at=now(),lease_token=null,
        lease_expires_at=null,last_error_code='ALREADY_RESERVED' where id=p_job_id;
      update public.messages set submission_outcome='uncertain',outcome_recorded_at=now(),
        outcome_reason_code='LEASE_RECOVERY',failure_code='UNCERTAIN'
        where send_key='autonomous-reply:'||v_decision.id::text
          and provider_message_id is null and submission_outcome is distinct from 'rejected';
      return jsonb_build_object('action','already_reserved');
    end if;
    if not p_enabled then
      update public.jobs set status='queued',run_at=now()+interval '5 minutes',
        lease_token=null,lease_expires_at=null,attempts=attempts-1,
        last_error_code='AUTO_REPLY_DISABLED' where id=p_job_id;
      return jsonb_build_object('action','deferred','reason','AUTO_REPLY_DISABLED');
    end if;
    if v_decision.status<>'planned' or v_decision.action not in ('reply','clarify')
      or v_decision.autonomous_category is null or v_conversation.status<>'open'
      or v_conversation.automation_mode<>'auto' then v_reason:='DECISION_INELIGIBLE';
    elsif v_conversation.version<>(v_job.payload->>'conversation_version')::bigint
      or v_decision.source_message_id is distinct from (select id from public.messages
        where conversation_id=v_conversation.id and direction='inbound'
        order by created_at desc,id desc limit 1) then v_reason:='SUPERSEDED';
    elsif exists(select 1 from public.messages where conversation_id=v_conversation.id
        and sender_type='agent' and direction='outbound'
        and created_at>=(select created_at from public.messages where id=v_decision.source_message_id))
      then v_reason:='HANDLED_BY_STAFF';
    elsif exists(select 1 from public.conversation_handoffs where conversation_id=v_conversation.id
        and closed_at is null) then v_reason:='HUMAN_TAKEOVER';
    elsif exists(select 1 from public.messages where conversation_id=v_conversation.id
        and sender_origin='autonomous_engagement' and created_at>now()-interval '1 hour')
      then v_reason:='REACTIVE_RATE_LIMIT';
    end if;
    if v_reason is null and v_decision.autonomous_category='verified_answer' then
      if jsonb_array_length(v_decision.knowledge_citations)=0 then v_reason:='KNOWLEDGE_MISSING'; end if;
      for v_item in select value from jsonb_array_elements(v_decision.knowledge_citations) loop
        if not exists(select 1 from public.knowledge_articles where id=(v_item->>'id')::uuid
          and version=(v_item->>'version')::bigint and status='verified') then
          v_reason:='KNOWLEDGE_CHANGED'; exit; end if;
      end loop;
    end if;
    if v_reason is null then
      v_policy:=app_private.evaluate_communication_policy(v_decision.customer_id,
        v_conversation.id,v_job.payload->>'mode','reactive_support',null,
        v_conversation.business_phone_number_id,null,null,now());
      if v_policy->>'decision'='deferred' then
        update public.jobs set status='queued',run_at=(v_policy->>'nextAt')::timestamptz,
          lease_token=null,lease_expires_at=null,last_error_code=v_policy->>'reason'
          where id=p_job_id;
        return jsonb_build_object('action','deferred','reason',v_policy->>'reason');
      elsif v_policy->>'decision'<>'allowed' then v_reason:=v_policy->>'reason'; end if;
    end if;
  end if;
  if v_reason is not null then
    update public.jobs set status='cancelled',finished_at=now(),lease_token=null,
      lease_expires_at=null,last_error_code=v_reason where id=p_job_id;
    update public.engagement_decisions set autonomous_outcome=v_reason where id=v_decision.id;
    return jsonb_build_object('action','suppressed','reason',v_reason);
  end if;
  insert into public.messages(conversation_id,customer_id,direction,sender_type,
    sender_origin,engagement_decision_id,message_type,status,send_key,body,send_mode)
  values(v_conversation.id,v_customer.id,'outbound','ai','autonomous_engagement',
    v_decision.id,'text','queued','autonomous-reply:'||v_decision.id::text,
    v_decision.proposed_text,v_job.payload->>'mode') returning id into v_message;
  perform public.capture_message_snapshot(v_message,'[]'::jsonb,
    'autonomous_engagement',null,v_decision.id);
  return jsonb_build_object('action','send','message_id',v_message,
    'phone_number_id',v_conversation.business_phone_number_id,
    'phone_e164',v_customer.phone_e164,'body',v_decision.proposed_text);
end; $$;

create function public.finish_autonomous_reply_job(p_job_id uuid,p_lease_token uuid,
  p_message_id uuid,p_provider_id text,p_outcome text) returns void
language plpgsql security definer set search_path='' as $$
declare v_job public.jobs%rowtype;
begin
  select * into v_job from public.jobs where id=p_job_id and type='autonomous_reply';
  if not found or not exists(select 1 from public.messages where id=p_message_id
    and send_key='autonomous-reply:'||(v_job.payload->>'decision_id')) then
    raise exception 'message_not_found' using errcode='P0002'; end if;
  perform public.complete_whatsapp_send(p_message_id,p_provider_id,p_outcome);
  update public.engagement_decisions set autonomous_outcome=case when p_provider_id is not null
    then 'ACCEPTED' else p_outcome end where id=(v_job.payload->>'decision_id')::uuid;
  update public.jobs set status='succeeded',finished_at=now(),lease_token=null,
    lease_expires_at=null,last_error_code=p_outcome
    where id=p_job_id and status='running' and lease_token=p_lease_token;
end; $$;
revoke all on function public.claim_autonomous_reply_job(integer),
  public.prepare_autonomous_reply_job(uuid,uuid,boolean),
  public.finish_autonomous_reply_job(uuid,uuid,uuid,text,text)
  from public,anon,authenticated;
grant execute on function public.claim_autonomous_reply_job(integer),
  public.prepare_autonomous_reply_job(uuid,uuid,boolean),
  public.finish_autonomous_reply_job(uuid,uuid,uuid,text,text) to service_role;

-- Unified policy also admits source-linked autonomous reactive replies without a staff actor.
create or replace function app_private.evaluate_communication_policy(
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
  if p_purpose in ('reactive_support','human_reply') and not (p_purpose='reactive_support' and p_actor is null and v_conversation.automation_mode='auto') and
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
create or replace function app_private.enforce_outbound_communication_policy() returns trigger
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
  elsif new.sender_type='ai' and new.sender_origin='autonomous_engagement' and new.engagement_decision_id is not null and exists(select 1 from public.engagement_decisions d where d.id=new.engagement_decision_id and d.customer_id=new.customer_id and d.conversation_id=new.conversation_id and d.action in ('reply','clarify') and d.autonomous_category is not null) then v_purpose:='reactive_support';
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

