-- Phase 7.5D: source-ordered customer memory without rewriting legacy evidence.
alter table public.customer_memories
  add column subject text,
  add column polarity text,
  add column superseded_by uuid references public.customer_memories(id);
alter table public.customer_memories add constraint customer_memory_subject_check
  check (subject is null or (char_length(subject) between 2 and 80 and subject=lower(btrim(subject))));
alter table public.customer_memories add constraint customer_memory_polarity_check
  check (polarity is null or polarity in ('positive','negative','neutral'));
alter table public.customer_memories add constraint customer_memory_structured_check
  check ((subject is null and polarity is null) or (subject is not null and polarity is not null));
create unique index customer_memory_structured_evidence_idx
  on public.customer_memories(customer_id,kind,memory_key) where subject is not null;
create index customer_memory_effective_idx
  on public.customer_memories(customer_id,kind,subject,observed_at desc)
  where status='active' and subject is not null;
create unique index customer_memory_one_current_idx
  on public.customer_memories(customer_id,kind,subject)
  where status='active' and subject is not null;

-- Historical rows have no verified subject or polarity. Preserve them but do not
-- let their old active status qualify a promotional campaign.
update public.customer_memories set status='resolved'
  where subject is null and status='active';

create function public.resolve_customer_memory(
  p_customer_id uuid,p_source_message_id uuid,p_kind text,p_subject text,
  p_value text,p_polarity text,p_memory_key text
) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_source public.messages%rowtype; v_id uuid; v_prior public.customer_memories%rowtype;
  v_subject text:=lower(btrim(p_subject)); v_status text:='active';
begin
  if p_kind not in ('preference','commitment','interest','requirement','budget','follow_up_time')
    or v_subject is null or v_subject !~ '^[[:alnum:] _-]{2,80}$'
    or p_polarity not in ('positive','negative','neutral')
    or p_value is null or char_length(btrim(p_value)) not between 1 and 500
    or p_memory_key is null or char_length(p_memory_key)>120 then
    raise exception 'INVALID_MEMORY' using errcode='22023'; end if;
  -- The same customer advisory lock serializes manual refresh and worker writes.
  perform pg_advisory_xact_lock(hashtextextended(p_customer_id::text,0));
  select * into v_source from public.messages
    where id=p_source_message_id and customer_id=p_customer_id and direction='inbound';
  if not found then raise exception 'INVALID_MEMORY_SOURCE' using errcode='P0001'; end if;
  select id into v_id from public.customer_memories
    where customer_id=p_customer_id and kind=p_kind and memory_key=p_memory_key
      and subject is not null;
  if v_id is not null then return v_id; end if;
  -- A negative statement is current evidence, but withdrawn requirements and
  -- cancelled commitments are not actionable future requirements/commitments.
  if p_polarity='neutral' or (p_polarity='negative' and p_kind in
    ('requirement','commitment','follow_up_time')) then v_status:='resolved'; end if;
  select * into v_prior from public.customer_memories
    where customer_id=p_customer_id and kind=p_kind and subject=v_subject
      and polarity in ('positive','negative')
    order by observed_at desc,source_message_id desc,id desc limit 1;
  if p_polarity='neutral' then
    v_status:='resolved';
  elsif v_prior.id is not null and v_prior.source_message_id=p_source_message_id then
    -- Two different values attributed to one message are ambiguous.
    v_status:='resolved';
    update public.customer_memories set status='resolved'
      where customer_id=p_customer_id and kind=p_kind and subject=v_subject
        and source_message_id=p_source_message_id and status='active';
  elsif v_prior.id is not null and
     (v_prior.observed_at,v_prior.source_message_id) >=
     (v_source.created_at,p_source_message_id) then
    v_status:='superseded';
  end if;
  if v_status<>'superseded' and p_polarity<>'neutral' then
    update public.customer_memories set status='superseded'
      where customer_id=p_customer_id and kind=p_kind and subject=v_subject
        and status='active';
  end if;
  insert into public.customer_memories(customer_id,source_message_id,kind,
    memory_key,value,status,observed_at,subject,polarity)
    values(p_customer_id,p_source_message_id,p_kind,p_memory_key,
      to_jsonb(btrim(p_value)),v_status,v_source.created_at,v_subject,p_polarity)
    returning id into v_id;
  insert into public.customer_memory_sources(memory_id,customer_id,message_id)
    values(v_id,p_customer_id,p_source_message_id);
  if v_status<>'superseded' and p_polarity<>'neutral' then
    update public.customer_memories set superseded_by=v_id
      where customer_id=p_customer_id and kind=p_kind and subject=v_subject
        and id<>v_id and status='superseded' and superseded_by is null;
  else
    update public.customer_memories set superseded_by=v_prior.id where id=v_id;
  end if;
  return v_id;
end; $$;
revoke all on function public.resolve_customer_memory(uuid,uuid,text,text,text,text,text)
  from public,anon,authenticated;
grant execute on function public.resolve_customer_memory(uuid,uuid,text,text,text,text,text)
  to service_role;

create function app_private.campaign_memory_reason(
  p_customer_id uuid,p_topic text,p_template_id uuid default null)
returns text language plpgsql stable security definer set search_path = '' as $$
declare v_topic text:=lower(btrim(p_topic)); v_match public.customer_memories%rowtype;
  v_template_topic text;
begin
  if exists(select 1 from public.conversation_handoffs h
    join public.conversations co on co.id=h.conversation_id
    where co.customer_id=p_customer_id and h.closed_at is null
      and h.reason='COMPLAINT') then return 'UNRESOLVED_COMPLAINT'; end if;
  if v_topic is null then
    -- An approved template's exact product name is useful negative evidence;
    -- generic names do not impose a new positive-interest requirement.
    select replace(name,'_',' ') into v_template_topic
      from public.whatsapp_templates where id=p_template_id;
    if exists(select 1 from public.customer_memories m
      where m.customer_id=p_customer_id and m.kind='interest'
        and m.subject=v_template_topic and m.status='active'
        and m.polarity='negative'
        and (m.expires_at is null or m.expires_at>now())) then
      return 'NEGATIVE_INTEREST'; end if;
    return null;
  end if;
  select * into v_match from public.customer_memories m
    where m.customer_id=p_customer_id and m.kind='interest'
      and m.subject=v_topic and m.status='active'
      and (m.expires_at is null or m.expires_at>now())
    order by m.observed_at desc,m.source_message_id desc limit 1;
  if v_match.id is not null then
    if v_match.polarity='negative' then return 'NEGATIVE_INTEREST'; end if;
    if v_match.polarity='positive' then return null; end if;
  end if;
  -- Staff-maintained interests remain eligible unless newer customer evidence
  -- explicitly rejects that exact topic.
  if exists(select 1 from public.customer_preferences p
    where p.customer_id=p_customer_id and exists(
      select 1 from unnest(p.interests) i where lower(btrim(i))=v_topic))
    then return null; end if;
  return 'IRRELEVANT_CAMPAIGN';
end; $$;
revoke all on function app_private.campaign_memory_reason(uuid,text,uuid)
  from public,anon,authenticated,service_role;

-- Existing 7.5C reservation calls the 7.5A engagement wrapper after the
-- unified policy gate. Replace only its relevance predicate, preserving jobs.
create or replace function public.prepare_campaign_send_with_engagement(
  p_job_id uuid,p_lease_token uuid,p_daily_limit integer,p_cooldown_hours integer
) returns jsonb language plpgsql set search_path = '' as $$
declare v_customer_id uuid; v_rec_id uuid; v_campaign_id uuid; v_topic text; v_reason text;
begin
  select r.customer_id,r.id,r.campaign_id,c.relevance_topic
    into v_customer_id,v_rec_id,v_campaign_id,v_topic
    from public.jobs j join public.campaign_recipients r
      on r.id=(j.payload->>'recipient_id')::uuid
      join public.campaigns c on c.id=r.campaign_id
    where j.id=p_job_id and j.status='running' and j.lease_token=p_lease_token
      and j.lease_expires_at>now();
  if v_customer_id is null then raise exception 'job_lease_lost' using errcode='P0002'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_customer_id::text,0));
  v_reason:=app_private.campaign_memory_reason(v_customer_id,v_topic,
    (select template_id from public.campaigns where id=v_campaign_id));
  if v_reason is not null then
    update public.campaign_recipients set status='skipped',outcome_code=v_reason
      where id=v_rec_id and status='pending';
    update public.jobs set status='succeeded',finished_at=now(),lease_token=null,
      lease_expires_at=null,last_error_code=v_reason
      where id=p_job_id and status='running' and lease_token=p_lease_token;
    if not exists(select 1 from public.campaign_recipients
      where campaign_id=v_campaign_id and status in ('pending','queued')) then
      update public.campaigns set status='completed',finished_at=now()
        where id=v_campaign_id and status in ('scheduled','running'); end if;
    return jsonb_build_object('action','skipped','reason',v_reason);
  end if;
  return public.prepare_campaign_send_with_takeover(p_job_id,p_lease_token,
    p_daily_limit,p_cooldown_hours);
end; $$;

create or replace function public.preview_campaign_with_engagement(
  p_id uuid,p_mode text,p_daily_limit integer,p_cooldown_hours integer
) returns jsonb language plpgsql set search_path = '' as $$
declare v_preview jsonb; v_topic text; v_segment_id uuid; v_suppressed integer;
begin
  v_preview:=public.preview_campaign(p_id,p_mode,p_daily_limit,p_cooldown_hours);
  select relevance_topic,segment_id into v_topic,v_segment_id
    from public.campaigns where id=p_id;
  select count(*) into v_suppressed from public.segment_customers sc
    join public.customers c on c.id=sc.customer_id
    where sc.segment_id=v_segment_id and c.status='active'
      and ((p_mode='mock' and c.is_test) or (p_mode='live' and not c.is_test))
      and (select e.decision from public.communication_consent_events e
        where e.customer_id=c.id and e.channel='whatsapp' and e.occurred_at<=now()
        order by e.occurred_at desc,e.id desc limit 1)='granted'
      and not exists(select 1 from public.messages m where m.customer_id=c.id
        and m.direction='outbound' and m.created_at>now()-make_interval(hours=>p_cooldown_hours))
      and app_private.campaign_memory_reason(c.id,v_topic,
        (select template_id from public.campaigns where id=p_id)) is not null;
  return v_preview || jsonb_build_object('engagementSuppressedNow',v_suppressed,
    'eligibleNow',greatest(0,(v_preview->>'eligibleNow')::integer-v_suppressed),
    'relevanceTopic',v_topic);
end; $$;

-- The 7.5C preview performs its own eligibility count. Use the same relevance
-- helper there, then the same read-only communication policy evaluator.
create or replace function public.preview_campaign_with_policy(
  p_id uuid,p_mode text,p_daily_limit integer,p_cooldown_hours integer
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_preview jsonb; v_campaign public.campaigns%rowtype;
  v_customer record; v_result jsonb; v_reason text;
  v_eligible integer:=0; v_deferred integer:=0; v_blocked integer:=0;
  v_engagement integer:=0; v_negative integer:=0;
begin
  if p_daily_limit<1 or p_cooldown_hours<0 or p_cooldown_hours>720 then
    raise exception 'INVALID_POLICY' using errcode='22023'; end if;
  v_preview:=public.preview_campaign_with_restrictions(
    p_id,p_mode,2147483647,0);
  select * into v_campaign from public.campaigns where id=p_id;
  for v_customer in select c.id from public.segment_customers sc
    join public.customers c on c.id=sc.customer_id
    where sc.segment_id=v_campaign.segment_id loop
    v_reason:=app_private.campaign_memory_reason(v_customer.id,
      v_campaign.relevance_topic,v_campaign.template_id);
    if v_reason is not null then
      v_blocked:=v_blocked+1; v_engagement:=v_engagement+1;
      if v_reason='NEGATIVE_INTEREST' then v_negative:=v_negative+1; end if;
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
    'engagementSuppressedNow',v_engagement,'negativeInterestNow',v_negative,
    'policyAsOf',now(),'dailyLimit',(
      select proactive_daily_cap from public.communication_policy_settings where singleton=true));
end; $$;
