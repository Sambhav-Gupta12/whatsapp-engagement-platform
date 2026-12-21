
-- Only the fixed renderer may authorize memory-only dispatch. Both entry points
-- call this under the same customer lock used by resolve_customer_memory.
alter table public.engagement_decisions drop constraint engagement_decisions_autonomous_category_check;
alter table public.engagement_decisions add constraint engagement_decisions_autonomous_category_check
  check(autonomous_category in ('verified_answer','greeting','clarification','customer_memory'));

create function app_private.safe_memory_recall(p_conversation uuid,p_request uuid)
returns text language plpgsql set search_path='' as $$
declare
  request public.messages%rowtype;
  item record;
  query text; recall_kind text; lang text:='en';
  amount text; stated text[]; value text;
  values_found text[]:='{}'; subjects text[]:='{}'; source_ids uuid[]:='{}';
  oldest timestamptz; count_rows integer:=0;
  budget_pattern constant text:='^(actually,?\s+)?(my\s+(monthly\s+)?budget\s+is\s+(now\s+)?|mera\s+(monthly\s+)?budget\s+|मेरा\s+(मासिक\s+)?बजट\s+)((inr|rs\.?|₹)\s*([0-9,]+)|([0-9,]+)\s*(rupees|inr|rs\.?|rupaye|रुपये))(\s+(per month|monthly|hai|है))?[.!।]?$';
  descriptor_pattern constant text:='^i (mainly |also )?(need|want|prefer) ([a-z ,]+)[.!]?$';
  vocabulary constant text:='^(basic|advanced|standard|priority|reporting|analytics|automated|reports|email|phone|support|dashboard|access|english|hindi|hinglish|whatsapp|calls|messages|contact|and)( (basic|advanced|standard|priority|reporting|analytics|automated|reports|email|phone|support|dashboard|access|english|hindi|hinglish|whatsapp|calls|messages|contact|and))*$';
begin
  select * into request from public.messages where id=p_request and conversation_id=p_conversation
    and direction='inbound' and message_type='text';
  if not found then return null; end if;
  query:=regexp_replace(lower(btrim(request.body)),'[?।]+$','');
  if query ~ '^(what (is|was)|what''s) my ((current|monthly) ){0,2}budget( again)?$' then recall_kind:='budget';
  elsif query ~ '^mera (monthly )?budget kitna (tha|hai)$' then recall_kind:='budget'; lang:='hinglish';
  elsif query ~ '^मेरा (मासिक )?बजट कितना (था|है)$' then recall_kind:='budget'; lang:='hi';
  elsif query ~ '^what (requirements? did i (mention|share)|features? do i need|are my requirements?)$' then recall_kind:='requirement';
  elsif query ~ '^what (preferences? did i (mention|share)|are my preferences?|do i prefer)$' then recall_kind:='preference';
  else return null; end if;

  for item in select m.*, s.body as source_body,s.created_at as source_at,s.id as source_id
    from public.customer_memories m join public.messages s on s.id=m.source_message_id
      and s.customer_id=m.customer_id
    where m.customer_id=request.customer_id and m.kind=recall_kind and m.status='active'
      and m.subject is not null and (m.expires_at is null or m.expires_at>now())
      and s.conversation_id=p_conversation and s.direction='inbound' and s.message_type='text'
  loop
    count_rows:=count_rows+1;
    if count_rows>5 or item.polarity<>'positive' or item.subject=any(subjects)
      or jsonb_typeof(item.value)<>'string' or item.source_at>=request.created_at then return null; end if;
    subjects:=array_append(subjects,item.subject);
    source_ids:=array_append(source_ids,item.source_id);
    oldest:=least(oldest,item.source_at);
    value:=lower(btrim(item.value #>> '{}'));
    if recall_kind='budget' then
      if count_rows<>1 or item.subject<>'monthly' or value !~ '^(inr|rs\.?|₹)?\s*([0-9]{1,8}|[0-9]{1,3}(,[0-9]{3}){1,2})(\s*(rupees|inr|rs\.?))?(\s*(/\s*month|per month|monthly))?$'
        then return null; end if;
      amount:=regexp_replace(value,'[^0-9]','','g');
      stated:=regexp_match(btrim(item.source_body),budget_pattern,'i');
      if stated is null or item.source_body !~* '(monthly|per month|मासिक)'
        or coalesce(stated[9],stated[10]) !~ '^([0-9]{1,8}|[0-9]{1,3}(,[0-9]{3}){1,2})$'
        or replace(coalesce(stated[9],stated[10]),',','') is distinct from amount then return null; end if;
    else
      stated:=regexp_match(lower(btrim(item.source_body)),descriptor_pattern);
      if stated is null or (recall_kind='preference' and stated[2]<>'prefer')
        or (recall_kind='requirement' and stated[2]='prefer') or length(value)>80 or value !~ vocabulary
        or regexp_replace(replace(stated[3],',',' '),'\s+',' ','g') !~ vocabulary
        or strpos(' '||regexp_replace(replace(stated[3],',',' '),'\s+',' ','g')||' ',' '||value||' ')=0
        then return null; end if;
      values_found:=array_append(values_found,value);
    end if;
  end loop;
  if count_rows=0 then return null; end if;
  -- Unprocessed intervening statements can invalidate even an active row.
  -- Permit only other bounded declarations and recognized read-only questions.
  if exists(select 1 from public.messages s where s.customer_id=request.customer_id
    and s.conversation_id=p_conversation and s.direction='inbound' and s.message_type='text'
    and s.created_at>=oldest and s.id<>p_request and not(s.id=any(source_ids))
    and not coalesce((
      (recall_kind<>'budget' and btrim(s.body) ~* budget_pattern)
      or (lower(btrim(s.body)) ~ descriptor_pattern
          and (recall_kind='budget'
            or (recall_kind='requirement' and (regexp_match(lower(btrim(s.body)),descriptor_pattern))[2]='prefer')
            or (recall_kind='preference' and (regexp_match(lower(btrim(s.body)),descriptor_pattern))[2] in ('need','want')))
          and regexp_replace(replace((regexp_match(lower(btrim(s.body)),descriptor_pattern))[3],',',' '),'\s+',' ','g') ~ vocabulary)
      or lower(btrim(s.body)) ~ '^(which plan would you recommend( for me| now)?|why do you think it is suitable for me|why did you recommend that|why should i choose it|why is [a-z][a-z0-9-]* a better choice for me|what (is|was) my ((current|monthly) ){0,2}budget( again)?|what requirements did i mention|what features do i need|what are my preferences|mera budget kitna (tha|hai)|मेरा बजट कितना (था|है))\?$'
    ),false)) then return null; end if;
  if recall_kind='budget' then
    return case lang when 'hi' then 'स्वचालित सहायक: आपने अपना मासिक बजट '||amount||' रुपये बताया था।'
      when 'hinglish' then 'AI assistant: Aapne apna monthly budget '||amount||' rupees bataya tha.'
      else 'Automated assistant: You said your monthly budget is INR '||amount||'.' end;
  end if;
  return 'Automated assistant: You mentioned '||
    (select string_agg(v,', ' order by v collate "C") from (select distinct unnest(values_found) v) x)||'.';
end; $$;
revoke all on function app_private.safe_memory_recall(uuid,uuid) from public,anon,authenticated;

create or replace function public.apply_engagement_decision_for_job_with_automation(
  p_job_id uuid,p_lease_token uuid,p_conversation_id uuid,p_source_message_id uuid,
  p_expected_version bigint,p_action text,p_reason_codes text[],p_proposed_text text,
  p_requested_at timestamptz,p_template_id uuid,p_mode text,p_business_account_id text,
  p_auto_enabled boolean,p_auto_category text,p_citations jsonb,p_purchase_interest boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_decision jsonb; v_id uuid; v_source public.messages%rowtype;
  v_item jsonb; v_article public.knowledge_articles%rowtype;
begin
  if p_auto_category='customer_memory' and coalesce(p_auto_enabled,false) then
    perform pg_advisory_xact_lock(hashtextextended(customer_id::text,0))
      from public.conversations where id=p_conversation_id;
  end if;
  v_decision:=public.apply_engagement_decision_for_job(p_job_id,p_lease_token,
    p_conversation_id,p_source_message_id,p_expected_version,p_action,p_reason_codes,
    p_proposed_text,p_requested_at,p_template_id,p_mode,p_business_account_id);
  v_id:=(v_decision->>'id')::uuid;
  if coalesce(p_purchase_interest,false) then perform app_private.record_engagement_lead(v_id); end if;
  if not coalesce(p_auto_enabled,false) or v_decision->>'action' not in ('reply','clarify')
    or p_auto_category not in ('verified_answer','greeting','clarification','customer_memory')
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
  elsif p_auto_category='customer_memory' then
    if v_decision->>'action'<>'reply' or
      app_private.safe_memory_recall(p_conversation_id,p_source_message_id) is distinct from p_proposed_text
      then return v_decision; end if;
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

create or replace function public.prepare_autonomous_reply_job(p_job_id uuid,p_lease_token uuid,
  p_enabled boolean, p_minute_cap integer default 5,
  p_hour_cap integer default 30) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_job public.jobs%rowtype; v_decision public.engagement_decisions%rowtype;
  v_conversation public.conversations%rowtype; v_customer public.customers%rowtype;
  v_item jsonb; v_policy jsonb; v_message uuid; v_reason text;
begin
  select * into v_job from public.jobs where id=p_job_id and type='autonomous_reply'
    and status='running' and lease_token=p_lease_token and lease_expires_at>now() for update;
  if not found then raise exception 'job_lease_lost' using errcode='P0002'; end if;
  if p_minute_cap is null or p_minute_cap not between 1 and 100
    or p_hour_cap is null or p_hour_cap not between 1 and 1000 then
    raise exception 'INVALID_REACTIVE_LIMIT' using errcode='22023'; end if;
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
    elsif exists(select 1 from public.messages m
        join public.engagement_decisions d on d.id=m.engagement_decision_id
        where d.source_message_id=v_decision.source_message_id
          and m.sender_origin='autonomous_engagement' and m.direction='outbound')
      then v_reason:='REACTIVE_SOURCE_ALREADY_REPLIED';
    elsif (select count(*) from public.messages where customer_id=v_decision.customer_id
        and direction='outbound' and sender_origin='autonomous_engagement'
        and created_at>now()-interval '1 minute')>=p_minute_cap
      then v_reason:='REACTIVE_MINUTE_CAP';
    elsif (select count(*) from public.messages where customer_id=v_decision.customer_id
        and direction='outbound' and sender_origin='autonomous_engagement'
        and created_at>now()-interval '1 hour')>=p_hour_cap
      then v_reason:='REACTIVE_HOUR_CAP';
    end if;
    if v_reason is null and v_decision.autonomous_category='verified_answer' then
      if jsonb_array_length(v_decision.knowledge_citations)=0 then v_reason:='KNOWLEDGE_MISSING'; end if;
      for v_item in select value from jsonb_array_elements(v_decision.knowledge_citations) loop
        if not exists(select 1 from public.knowledge_articles where id=(v_item->>'id')::uuid
          and version=(v_item->>'version')::bigint and status='verified') then
          v_reason:='KNOWLEDGE_CHANGED'; exit; end if;
      end loop;
    end if;
    if v_reason is null and v_decision.autonomous_category='customer_memory' and
      (v_decision.action<>'reply' or v_decision.knowledge_citations<>'[]'::jsonb or
       app_private.safe_memory_recall(v_decision.conversation_id,v_decision.source_message_id)
        is distinct from v_decision.proposed_text) then
      v_reason:='MEMORY_CHANGED';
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
