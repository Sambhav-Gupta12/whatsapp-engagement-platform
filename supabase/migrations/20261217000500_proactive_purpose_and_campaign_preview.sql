-- Phase 10D.2: count trusted proactive purposes and expose bounded preview details.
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
        and (communication_purpose in ('promotion','follow_up') or communication_purpose is null)
        and created_at>p_at-make_interval(hours=>v_settings.proactive_cooldown_hours);
    if v_last is not null and v_last+make_interval(hours=>v_settings.proactive_cooldown_hours)>v_next then
      v_next:=v_last+make_interval(hours=>v_settings.proactive_cooldown_hours);
      v_reason:='COOLDOWN'; end if;
    if (select count(*) from public.messages where customer_id=p_customer_id
      and direction='outbound'
      and (communication_purpose in ('promotion','follow_up') or communication_purpose is null)
      and created_at>p_at-interval '24 hours')
      >=v_settings.proactive_customer_daily_cap then
      select created_at+interval '24 hours' into v_first from public.messages
        where customer_id=p_customer_id and direction='outbound'
          and (communication_purpose in ('promotion','follow_up') or communication_purpose is null)
          and created_at>p_at-interval '24 hours'
        order by created_at desc,id desc
        offset (v_settings.proactive_customer_daily_cap-1) limit 1;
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

create or replace function public.preview_campaign_with_policy(
  p_id uuid,p_mode text,p_daily_limit integer,p_cooldown_hours integer
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_preview jsonb; v_campaign public.campaigns%rowtype;
  v_customer record; v_result jsonb; v_reason text;
  v_eligible integer:=0; v_deferred integer:=0; v_blocked integer:=0;
  v_engagement integer:=0; v_negative integer:=0;
  v_details jsonb:='[]'::jsonb; v_status text; v_at timestamptz:=now();
  v_timezone text;
begin
  if p_daily_limit<1 or p_cooldown_hours<0 or p_cooldown_hours>720 then
    raise exception 'INVALID_POLICY' using errcode='22023'; end if;
  v_preview:=public.preview_campaign_with_restrictions(
    p_id,p_mode,2147483647,0);
  select * into v_campaign from public.campaigns where id=p_id;
  for v_customer in select c.id,c.display_name from public.segment_customers sc
    join public.customers c on c.id=sc.customer_id
    where sc.segment_id=v_campaign.segment_id order by c.id loop
    v_reason:=app_private.campaign_memory_reason(v_customer.id,
      v_campaign.relevance_topic,v_campaign.template_id);
    if v_reason is not null then
      v_blocked:=v_blocked+1; v_engagement:=v_engagement+1;
      if v_reason='NEGATIVE_INTEREST' then v_negative:=v_negative+1; end if;
      v_result:=jsonb_build_object('decision','blocked','reason',v_reason);
    else
      v_result:=app_private.evaluate_communication_policy(v_customer.id,null,
        p_mode,'promotion',v_campaign.template_id,v_campaign.phone_number_id,
        null,v_campaign.business_account_id,v_at);
      case v_result->>'decision'
        when 'allowed' then v_eligible:=v_eligible+1;
        when 'deferred' then v_deferred:=v_deferred+1;
        else v_blocked:=v_blocked+1;
      end case;
    end if;
    if jsonb_array_length(v_details)<100 then
      select coalesce(p.contact_timezone,s.default_timezone) into v_timezone
        from public.communication_policy_settings s
        left join public.customer_preferences p on p.customer_id=v_customer.id
        where s.singleton=true;
      v_status:=case v_result->>'decision' when 'allowed' then 'eligible'
        when 'deferred' then 'deferred' else 'blocked' end;
      v_details:=v_details||jsonb_build_array(jsonb_build_object(
        'customerId',v_customer.id,'displayName',v_customer.display_name,
        'status',v_status,'reason',v_result->>'reason',
        'contactTimezone',v_timezone,
        'nextAt',v_result->>'nextAt'));
    end if;
  end loop;
  return v_preview||jsonb_build_object('eligibleNow',v_eligible,
    'deferredNow',v_deferred,'policyBlockedNow',v_blocked,
    'engagementSuppressedNow',v_engagement,'negativeInterestNow',v_negative,
    'recipientEligibility',v_details,'recipientEligibilityLimit',100,
    'policyAsOf',v_at,'dailyLimit',(
      select proactive_daily_cap from public.communication_policy_settings where singleton=true));
end; $$;
