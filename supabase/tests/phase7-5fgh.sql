-- Migration chain smoke and restrictive API grants.
do $$ begin
  if not exists(select 1 from information_schema.columns where table_name='messages'
      and column_name='submission_outcome') then raise exception 'missing dispatch outcome'; end if;
  if not exists(select 1 from information_schema.columns where table_name='engagement_decisions'
      and column_name='autonomous_category') then raise exception 'missing auto category'; end if;
  if not has_function_privilege('service_role',
      'public.prepare_autonomous_reply_job(uuid,uuid,boolean)','EXECUTE') then
    raise exception 'service role cannot dispatch'; end if;
  if has_function_privilege('authenticated',
      'public.prepare_autonomous_reply_job(uuid,uuid,boolean)','EXECUTE') then
    raise exception 'client can dispatch'; end if;
end $$;

begin;
insert into auth.users(id,email) values
 ('10000000-0000-4000-8000-000000000091','operator@example.invalid');
insert into public.staff_profiles(user_id,display_name,role) values
 ('10000000-0000-4000-8000-000000000091','Operator','admin');
insert into public.customers(id,phone_e164,display_name,is_test) values
 ('20000000-0000-4000-8000-000000000091','+15550000991','Mock One',true),
 ('20000000-0000-4000-8000-000000000092','+15550000992','Mock Two',true),
 ('20000000-0000-4000-8000-000000000093','+15550000993','Mock Three',true);
insert into public.communication_consent_events(customer_id,decision,source,evidence_reference,occurred_at)
 select id,'granted','test','fgh-'||id::text,now()-interval '1 day' from public.customers;
insert into public.conversations(id,customer_id,business_phone_number_id) values
 ('30000000-0000-4000-8000-000000000091','20000000-0000-4000-8000-000000000091','phone-1'),
 ('30000000-0000-4000-8000-000000000092','20000000-0000-4000-8000-000000000092','phone-1'),
 ('30000000-0000-4000-8000-000000000093','20000000-0000-4000-8000-000000000093','phone-1');
insert into public.messages(id,conversation_id,customer_id,direction,sender_type,
 message_type,status,provider_message_id,provider_occurred_at,body) values
 ('40000000-0000-4000-8000-000000000091','30000000-0000-4000-8000-000000000091',
  '20000000-0000-4000-8000-000000000091','inbound','customer','text','received',
  'fgh-in-1',now()-interval '1 minute','hello'),
 ('40000000-0000-4000-8000-000000000092','30000000-0000-4000-8000-000000000092',
  '20000000-0000-4000-8000-000000000092','inbound','customer','text','received',
  'fgh-in-2',now()-interval '1 minute','I want to buy this product'),
 ('40000000-0000-4000-8000-000000000093','30000000-0000-4000-8000-000000000093',
  '20000000-0000-4000-8000-000000000093','inbound','customer','text','received',
  'fgh-in-3',now()-interval '1 minute','Please follow up with me');
update public.communication_policy_settings set operational_daily_cap=1000;
insert into public.jobs(id,type,idempotency_key,payload,status,attempts,lease_token,
 lease_expires_at,engagement_source_message_id,engagement_conversation_id,engagement_customer_id)
values
 ('50000000-0000-4000-8000-000000000091','engagement_process','fgh-process-1','{}',
 'running',1,'60000000-0000-4000-8000-000000000091',now()+interval '5 minutes',
 '40000000-0000-4000-8000-000000000091','30000000-0000-4000-8000-000000000091',
 '20000000-0000-4000-8000-000000000091'),
 ('50000000-0000-4000-8000-000000000092','engagement_process','fgh-process-2','{}',
 'running',1,'60000000-0000-4000-8000-000000000092',now()+interval '5 minutes',
 '40000000-0000-4000-8000-000000000092','30000000-0000-4000-8000-000000000092',
 '20000000-0000-4000-8000-000000000092'),
 ('50000000-0000-4000-8000-000000000093','engagement_process','fgh-process-3','{}',
 'running',1,'60000000-0000-4000-8000-000000000093',now()+interval '5 minutes',
 '40000000-0000-4000-8000-000000000093','30000000-0000-4000-8000-000000000093',
 '20000000-0000-4000-8000-000000000093');
do $$ declare v_decision jsonb; v_job jsonb; v_prepared jsonb; v_message uuid;
begin
  v_decision:=public.apply_engagement_decision_for_job_with_automation(
    '50000000-0000-4000-8000-000000000091','60000000-0000-4000-8000-000000000091',
    '30000000-0000-4000-8000-000000000091','40000000-0000-4000-8000-000000000091',
    (select version from public.conversations where id='30000000-0000-4000-8000-000000000091'),
    'reply',array['SAFE_GREETING'],'Automated assistant: Hello! How can I help?',
    null,null,'mock',null,true,'greeting','[]',false);
  if not exists(select 1 from public.jobs where type='autonomous_reply'
    and payload->>'decision_id'=v_decision->>'id') then raise exception 'auto job absent'; end if;
  v_job:=public.claim_autonomous_reply_job(60);
  v_prepared:=public.prepare_autonomous_reply_job((v_job->>'job_id')::uuid,
    (v_job->>'lease_token')::uuid,true);
  if v_prepared->>'action'<>'send' then raise exception 'auto reservation failed: %',v_prepared; end if;
  v_message:=(v_prepared->>'message_id')::uuid;
  if not exists(select 1 from public.messages m join public.message_snapshots s
    on s.message_id=m.id where m.id=v_message and m.sender_type='ai'
      and m.engagement_decision_id=(v_decision->>'id')::uuid
      and s.rendered_content->>'text'='Automated assistant: Hello! How can I help?') then
    raise exception 'auto snapshot or attribution absent'; end if;
  v_prepared:=public.prepare_autonomous_reply_job((v_job->>'job_id')::uuid,
    (v_job->>'lease_token')::uuid,true);
  if v_prepared->>'action'<>'already_reserved' or not exists(select 1 from public.messages
    where id=v_message and submission_outcome='uncertain') then
    raise exception 'crash recovery might resend'; end if;
  perform public.finish_autonomous_reply_job((v_job->>'job_id')::uuid,
    (v_job->>'lease_token')::uuid,v_message,'mock-accepted',null);
  if not exists(select 1 from public.messages where id=v_message
    and submission_outcome='accepted' and provider_accepted_at is not null) then
    raise exception 'late acceptance not reconciled'; end if;
  perform public.complete_whatsapp_send(v_message,null,'UNCERTAIN');
  if not exists(select 1 from public.messages where id=v_message
    and submission_outcome='accepted') then raise exception 'accepted outcome regressed'; end if;

  v_decision:=public.apply_engagement_decision_for_job_with_automation(
    '50000000-0000-4000-8000-000000000092','60000000-0000-4000-8000-000000000092',
    '30000000-0000-4000-8000-000000000092','40000000-0000-4000-8000-000000000092',
    (select version from public.conversations where id='30000000-0000-4000-8000-000000000092'),
    'none',array['PURCHASE_EVIDENCE'],null,null,null,'mock',null,false,null,'[]',true);
  if (select count(*) from public.leads where customer_id='20000000-0000-4000-8000-000000000092')<>1
    or not exists(select 1 from public.lead_activities where activity_type='system_evidence'
      and details->>'engagement_decision_id'=v_decision->>'id') then
    raise exception 'lead evidence absent'; end if;
  perform app_private.record_engagement_lead((v_decision->>'id')::uuid);
  if (select count(*) from public.leads where customer_id='20000000-0000-4000-8000-000000000092')<>1
    or (select count(*) from public.lead_activities where activity_type='system_evidence')<>1 then
    raise exception 'lead replay duplicated'; end if;
  insert into public.messages(id,conversation_id,customer_id,direction,sender_type,
    message_type,status,provider_message_id,provider_occurred_at,body) values
    ('40000000-0000-4000-8000-000000000094','30000000-0000-4000-8000-000000000092',
     '20000000-0000-4000-8000-000000000092','inbound','customer','text','received',
     'fgh-in-4',now(),'I would like to purchase the premium plan. How can I proceed?');
  insert into public.engagement_decisions(id,conversation_id,customer_id,source_message_id,
    action,reason_codes) values
    ('70000000-0000-4000-8000-000000000094','30000000-0000-4000-8000-000000000092',
     '20000000-0000-4000-8000-000000000092','40000000-0000-4000-8000-000000000094',
     'handoff',array['KNOWLEDGE_UNAVAILABLE']);
  perform app_private.record_engagement_lead('70000000-0000-4000-8000-000000000094');
  if (select count(*) from public.leads where customer_id='20000000-0000-4000-8000-000000000092')<>1
    or (select count(*) from public.lead_activities where activity_type='system_evidence')<>2 then
    raise exception 'purchase handoff did not reuse active lead'; end if;
  update public.leads set status='converted',converted_at=now()
    where customer_id='20000000-0000-4000-8000-000000000092';
  insert into public.messages(id,conversation_id,customer_id,direction,sender_type,
    message_type,status,provider_message_id,provider_occurred_at,body) values
    ('40000000-0000-4000-8000-000000000095','30000000-0000-4000-8000-000000000092',
     '20000000-0000-4000-8000-000000000092','inbound','customer','text','received',
     'fgh-in-5',now(),'I want to subscribe to the Premium plan.');
  insert into public.engagement_decisions(id,conversation_id,customer_id,source_message_id,
    action,reason_codes) values
    ('70000000-0000-4000-8000-000000000095','30000000-0000-4000-8000-000000000092',
     '20000000-0000-4000-8000-000000000092','40000000-0000-4000-8000-000000000095',
     'handoff',array['KNOWLEDGE_UNAVAILABLE']);
  if app_private.record_engagement_lead('70000000-0000-4000-8000-000000000095') is not null
    or (select count(*) from public.leads where customer_id='20000000-0000-4000-8000-000000000092')<>1 then
    raise exception 'terminal lead protection failed'; end if;
  insert into public.customers(id,phone_e164,display_name,is_test) values
    ('20000000-0000-4000-8000-000000000094','+15550000994','Mock Four',true);
  insert into public.conversations(id,customer_id,business_phone_number_id) values
    ('30000000-0000-4000-8000-000000000094','20000000-0000-4000-8000-000000000094','phone-1');
  insert into public.messages(id,conversation_id,customer_id,direction,sender_type,
    message_type,status,provider_message_id,provider_occurred_at,body) values
    ('40000000-0000-4000-8000-000000000096','30000000-0000-4000-8000-000000000094',
     '20000000-0000-4000-8000-000000000094','inbound','customer','text','received',
     'fgh-in-6',now(),'I would like to purchase the premium plan. How can I proceed?');
  insert into public.engagement_decisions(id,conversation_id,customer_id,source_message_id,
    action,reason_codes) values
    ('70000000-0000-4000-8000-000000000096','30000000-0000-4000-8000-000000000094',
     '20000000-0000-4000-8000-000000000094','40000000-0000-4000-8000-000000000096',
     'reply',array['VERIFIED_ANSWER']);
  perform app_private.record_engagement_lead('70000000-0000-4000-8000-000000000096');
  if not exists(select 1 from public.leads where customer_id='20000000-0000-4000-8000-000000000094'
    and source_message_id='40000000-0000-4000-8000-000000000096'
    and engagement_decision_id='70000000-0000-4000-8000-000000000096') then
    raise exception 'affirmative purchase lead creation failed'; end if;

  v_prepared:=public.reserve_whatsapp_message_with_snapshot(
    '20000000-0000-4000-8000-000000000091','phone-1',null,'Test outcome',
    'fgh-direct-1','10000000-0000-4000-8000-000000000091','mock','fgh-fingerprint',null,'[]');
  v_message:=(v_prepared->>'id')::uuid;
  perform public.complete_whatsapp_send(v_message,null,'UNCERTAIN');
  if not exists(select 1 from public.messages where id=v_message
    and submission_outcome='uncertain' and status='queued' and failed_at is null) then
    raise exception 'ambiguous outcome lost: %',
      (select row_to_json(x) from (select submission_outcome,status,failed_at,
       failure_code from public.messages where id=v_message) x); end if;
  perform public.reconcile_uncertain_message(v_message,
    '10000000-0000-4000-8000-000000000091','accepted','mock-reconciled',
    'Verified provider dashboard receipt');
  if not exists(select 1 from public.messages where id=v_message
    and submission_outcome='accepted' and provider_message_id='mock-reconciled')
    or not exists(select 1 from public.message_reconciliations where message_id=v_message) then
    raise exception 'operator reconciliation absent'; end if;
  begin
    perform public.reconcile_uncertain_message(v_message,
      '10000000-0000-4000-8000-000000000091','rejected',null,'Duplicate request');
    raise exception 'duplicate reconciliation accepted';
  exception when sqlstate 'P0002' then null; end;

  v_decision:=public.apply_engagement_decision_for_job_with_automation(
    '50000000-0000-4000-8000-000000000093','60000000-0000-4000-8000-000000000093',
    '30000000-0000-4000-8000-000000000093','40000000-0000-4000-8000-000000000093',
    (select version from public.conversations where id='30000000-0000-4000-8000-000000000093'),
    'clarify',array['FOLLOW_UP_TIME_UNCLEAR'],
    'Automated assistant: What time would you like us to follow up?',
    null,null,'mock',null,true,'clarification','[]',false);
  v_job:=public.claim_autonomous_reply_job(60);
  v_prepared:=public.prepare_autonomous_reply_job((v_job->>'job_id')::uuid,
    (v_job->>'lease_token')::uuid,true);
  if v_prepared->>'action'<>'send' or not exists(select 1 from public.messages
    where id=(v_prepared->>'message_id')::uuid and engagement_decision_id=(v_decision->>'id')::uuid)
    then raise exception 'safe clarification not reserved'; end if;
end $$;
rollback;
