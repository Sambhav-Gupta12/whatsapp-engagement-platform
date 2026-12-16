-- Customer-serialized burst accounting includes uncertain reservations.
drop function public.prepare_autonomous_reply_job(uuid,uuid,boolean);
create function public.prepare_autonomous_reply_job(p_job_id uuid,p_lease_token uuid,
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

revoke all on function public.prepare_autonomous_reply_job(uuid,uuid,boolean,integer,integer)
  from public,anon,authenticated;
grant execute on function public.prepare_autonomous_reply_job(uuid,uuid,boolean,integer,integer)
  to service_role;
