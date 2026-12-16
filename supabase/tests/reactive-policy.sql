-- Runs inside the Phase 7.5F/G/H fixture transaction after its first autonomous reservation.
do $$
declare v_source uuid; v_decision uuid; v_job uuid; v_lease uuid; v_result jsonb;
begin
  -- A second distinct inbound in the same hour is eligible.
  insert into public.messages(conversation_id,customer_id,direction,sender_type,
    message_type,status,provider_message_id,provider_occurred_at,body,created_at)
  values('30000000-0000-4000-8000-000000000093','20000000-0000-4000-8000-000000000093',
    'inbound','customer','text','received','reactive-second',now(),'hello',now()+interval '1 second') returning id into v_source;
  insert into public.engagement_decisions(conversation_id,customer_id,source_message_id,
    action,reason_codes,proposed_text,autonomous_category,knowledge_citations)
  values('30000000-0000-4000-8000-000000000093','20000000-0000-4000-8000-000000000093',
    v_source,'reply',array['SAFE_GREETING'],'Automated assistant: Hello!',
    'greeting','[]'::jsonb) returning id into v_decision;
  v_lease:=gen_random_uuid();
  insert into public.jobs(type,idempotency_key,payload,status,attempts,lease_token,lease_expires_at)
  values('autonomous_reply','reactive-second-job',jsonb_build_object('decision_id',v_decision,
    'mode','mock','conversation_version',(select version from public.conversations
    where id='30000000-0000-4000-8000-000000000093')),'running',1,v_lease,now()+interval '5 minutes')
  returning id into v_job;
  v_result:=public.prepare_autonomous_reply_job(v_job,v_lease,true,5,30);
  if v_result->>'action'<>'send' then raise exception 'second turn blocked: %',v_result; end if;
  -- A distinct third source hits a configured two-per-minute burst limit.
  insert into public.messages(conversation_id,customer_id,direction,sender_type,
    message_type,status,provider_message_id,provider_occurred_at,body,created_at)
  values('30000000-0000-4000-8000-000000000093','20000000-0000-4000-8000-000000000093',
    'inbound','customer','text','received','reactive-third',now(),'hello',now()+interval '2 seconds') returning id into v_source;
  insert into public.engagement_decisions(conversation_id,customer_id,source_message_id,
    action,reason_codes,proposed_text,autonomous_category,knowledge_citations)
  values('30000000-0000-4000-8000-000000000093','20000000-0000-4000-8000-000000000093',
    v_source,'reply',array['SAFE_GREETING'],'Automated assistant: Hello!',
    'greeting','[]'::jsonb) returning id into v_decision;
  v_lease:=gen_random_uuid();
  insert into public.jobs(type,idempotency_key,payload,status,attempts,lease_token,lease_expires_at)
  values('autonomous_reply','reactive-third-job',jsonb_build_object('decision_id',v_decision,
    'mode','mock','conversation_version',(select version from public.conversations
    where id='30000000-0000-4000-8000-000000000093')),'running',1,v_lease,now()+interval '5 minutes')
  returning id into v_job;
  v_result:=public.prepare_autonomous_reply_job(v_job,v_lease,true,2,30);
  if v_result->>'reason'<>'REACTIVE_MINUTE_CAP' then raise exception 'minute cap missed: %',v_result; end if;
  -- The hour limit has its own reason after the minute window is allowed.
  insert into public.messages(conversation_id,customer_id,direction,sender_type,
    message_type,status,provider_message_id,provider_occurred_at,body,created_at)
  values('30000000-0000-4000-8000-000000000093','20000000-0000-4000-8000-000000000093',
    'inbound','customer','text','received','reactive-fourth',now(),'hello',now()+interval '3 seconds') returning id into v_source;
  insert into public.engagement_decisions(conversation_id,customer_id,source_message_id,
    action,reason_codes,proposed_text,autonomous_category,knowledge_citations)
  values('30000000-0000-4000-8000-000000000093','20000000-0000-4000-8000-000000000093',
    v_source,'reply',array['SAFE_GREETING'],'Automated assistant: Hello!',
    'greeting','[]'::jsonb) returning id into v_decision;
  v_lease:=gen_random_uuid();
  insert into public.jobs(type,idempotency_key,payload,status,attempts,lease_token,lease_expires_at)
  values('autonomous_reply','reactive-fourth-job',jsonb_build_object('decision_id',v_decision,
    'mode','mock','conversation_version',(select version from public.conversations
    where id='30000000-0000-4000-8000-000000000093')),'running',1,v_lease,now()+interval '5 minutes')
  returning id into v_job;
  v_result:=public.prepare_autonomous_reply_job(v_job,v_lease,true,5,2);
  if v_result->>'reason'<>'REACTIVE_HOUR_CAP' then raise exception 'hour cap missed: %',v_result; end if;
end $$;

