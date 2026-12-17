begin;
insert into public.customers(id,phone_e164,display_name,is_test) values
 ('20000000-0000-4000-8000-0000000000a1','+15550000777','Journey',true);
insert into public.communication_consent_events(customer_id,decision,source,evidence_reference,occurred_at)
 values('20000000-0000-4000-8000-0000000000a1','granted','test','journey-consent',
 now()-interval '1 day');
update public.communication_policy_settings set operational_daily_cap=1000;
do $$ declare v_event jsonb; v_webhook jsonb; v_process jsonb; v_reply jsonb;
 v_decision jsonb; v_source uuid; v_conversation uuid; v_job jsonb;
begin
 v_event:=jsonb_build_object('key','in:journey-hello','type','inbound',
  'message_id','journey-hello','phone_number_id','phone-1','from','15550000777',
  'timestamp',(floor(extract(epoch from now()))::bigint)::text,'message_type','text',
  'body','hello');
 if public.enqueue_whatsapp_events(jsonb_build_array(v_event))<>1 or
  public.enqueue_whatsapp_events(jsonb_build_array(v_event))<>0 then
  raise exception 'webhook dedupe failed'; end if;
 v_webhook:=public.claim_whatsapp_job(30);
 perform public.complete_whatsapp_job_with_engagement((v_webhook->>'job_id')::uuid,
  (v_webhook->>'lease_token')::uuid,true);
 select id,conversation_id into v_source,v_conversation from public.messages
  where provider_message_id='journey-hello';
 v_process:=public.claim_engagement_process_job(180);
 if (v_process->>'source_message_id')::uuid<>v_source then
  raise exception 'automatic engagement job missing'; end if;
 v_decision:=public.apply_engagement_decision_for_job_with_automation(
  (v_process->>'job_id')::uuid,(v_process->>'lease_token')::uuid,
  v_conversation,v_source,(select version from public.conversations where id=v_conversation),
  'reply',array['SAFE_GREETING'],'Automated assistant: Hello! How can I help?',
  null,null,'mock',null,true,'greeting','[]',false);
 perform public.complete_engagement_process_job((v_process->>'job_id')::uuid,
  (v_process->>'lease_token')::uuid);
 v_job:=public.claim_autonomous_reply_job(60);
 v_reply:=public.prepare_autonomous_reply_job((v_job->>'job_id')::uuid,
  (v_job->>'lease_token')::uuid,true);
 if v_reply->>'action'<>'send' then raise exception 'autonomous reply not reserved: %',v_reply; end if;
 perform public.finish_autonomous_reply_job((v_job->>'job_id')::uuid,
  (v_job->>'lease_token')::uuid,(v_reply->>'message_id')::uuid,'mock-journey',null);
 if (select count(*) from public.messages where engagement_decision_id=(v_decision->>'id')::uuid)<>1
  or not exists(select 1 from public.message_snapshots where message_id=(v_reply->>'message_id')::uuid)
  or (select submission_outcome from public.messages where id=(v_reply->>'message_id')::uuid)<>'accepted'
  then raise exception 'journey attribution or snapshot missing'; end if;
end $$;
-- Separate webhook journeys into transactions so now()-based created_at
-- reflects their actual arrival order, as it does in worker execution.
commit;
select pg_sleep(0.02);
begin;
do $$ declare v_event jsonb; v_webhook jsonb; v_process jsonb; v_source uuid;
 v_conversation uuid; v_decision jsonb;
begin
 v_event:=jsonb_build_object('key','in:journey-buy','type','inbound',
  'message_id','journey-buy','phone_number_id','phone-1','from','15550000777',
  'timestamp',(floor(extract(epoch from now()))::bigint)::text,'message_type','text',
  'body','I want to buy this product');
 perform public.enqueue_whatsapp_events(jsonb_build_array(v_event));
 v_webhook:=public.claim_whatsapp_job(30);
 perform public.complete_whatsapp_job_with_engagement((v_webhook->>'job_id')::uuid,
  (v_webhook->>'lease_token')::uuid,true);
 select id,conversation_id into v_source,v_conversation from public.messages
  where provider_message_id='journey-buy';
 v_process:=public.claim_engagement_process_job(180);
 if (v_process->>'source_message_id')::uuid is distinct from v_source then
   raise exception 'purchase engagement source mismatch'; end if;
 v_decision:=public.apply_engagement_decision_for_job_with_automation(
  (v_process->>'job_id')::uuid,(v_process->>'lease_token')::uuid,
  v_conversation,v_source,(select version from public.conversations where id=v_conversation),
  'none',array['PURCHASE_EVIDENCE'],null,null,null,'mock',null,false,null,'[]',true);
 if (select count(*) from public.leads where customer_id='20000000-0000-4000-8000-0000000000a1'
   and status in ('new','contacted','qualified'))<>1
   or not exists(select 1 from public.lead_activities where activity_type='system_evidence'
     and details->>'engagement_decision_id'=v_decision->>'id') then
   raise exception 'webhook-to-lead journey failed'; end if;
 if public.enqueue_whatsapp_events(jsonb_build_array(v_event))<>0 then
   raise exception 'duplicate purchase webhook accepted'; end if;
end $$;
rollback;
