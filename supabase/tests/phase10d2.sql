begin;
insert into auth.users(id,email) values ('aa000000-0000-4000-8000-0000000000d2','d2@example.invalid');
insert into public.staff_profiles(user_id,display_name,role) values
 ('aa000000-0000-4000-8000-0000000000d2','D2 Admin','admin');
insert into public.customers(id,phone_e164,display_name,is_test) values
 ('bb000000-0000-4000-8000-0000000000d2','+15550000401','D2 Customer',true);
insert into public.communication_consent_events(customer_id,decision,source,evidence_reference,occurred_at) values
 ('bb000000-0000-4000-8000-0000000000d2','granted','test','d2',now()-interval '2 days');
insert into public.conversations(id,customer_id,business_phone_number_id) values
 ('cc000000-0000-4000-8000-0000000000d2','bb000000-0000-4000-8000-0000000000d2','123456');
insert into public.whatsapp_templates(id,business_account_id,provider_template_id,name,language_code,category,approval_status,components,synced_at) values
 ('dd000000-0000-4000-8000-0000000000d2','business-1','d2-promo','d2_promo','en','marketing','approved','[]',now());
insert into public.segments(id,name) values ('ee000000-0000-4000-8000-0000000000d2','D2 Segment');
insert into public.segment_customers(segment_id,customer_id) values
 ('ee000000-0000-4000-8000-0000000000d2','bb000000-0000-4000-8000-0000000000d2');
update public.communication_policy_settings set default_contact_start='00:00',
 default_contact_end='23:59:59.999999',proactive_cooldown_hours=24,
 proactive_customer_daily_cap=3,proactive_daily_cap=1000,operational_daily_cap=1000;
insert into public.messages(conversation_id,customer_id,direction,sender_type,message_type,status,provider_message_id,provider_occurred_at,body)
 values ('cc000000-0000-4000-8000-0000000000d2','bb000000-0000-4000-8000-0000000000d2',
 'inbound','customer','text','received','d2-in',now(),'Hi');
do $$ declare v_result jsonb; v_campaign uuid; v_job jsonb; v_prepared jsonb;
begin
 for i in 1..13 loop
  v_result:=public.reserve_whatsapp_message_with_policy('bb000000-0000-4000-8000-0000000000d2',
   '123456',null,'Support','d2-reactive-'||i,'aa000000-0000-4000-8000-0000000000d2','mock',
   'd2-reactive-'||i,'business-1');
  if v_result->>'created'<>'true' then raise exception 'reactive reservation % failed: %',i,v_result; end if;
 end loop;
 if (select count(*) from public.messages where customer_id='bb000000-0000-4000-8000-0000000000d2'
  and communication_purpose='reactive_support')<>13 then raise exception 'reactive purpose mismatch'; end if;
 v_result:=app_private.evaluate_communication_policy('bb000000-0000-4000-8000-0000000000d2',
  'cc000000-0000-4000-8000-0000000000d2','mock','follow_up',null,'123456',null,'business-1',now());
 if v_result->>'decision'<>'allowed' then raise exception 'reactive history blocked follow-up: %',v_result; end if;
 v_campaign:=public.save_campaign_with_relevance(null,'D2 campaign',
  'ee000000-0000-4000-8000-0000000000d2','dd000000-0000-4000-8000-0000000000d2',
  '{}'::jsonb,'aa000000-0000-4000-8000-0000000000d2',null);
 v_result:=public.preview_campaign_with_policy(v_campaign,'mock',1000,24);
 if v_result->>'eligibleNow'<>'1' or v_result #>> '{recipientEligibility,0,status}'<>'eligible'
  or v_result #>> '{recipientEligibility,0,reason}'<>'ALLOWED' then
  raise exception '13 reactive reservations deferred campaign: %',v_result; end if;
 perform public.schedule_campaign(v_campaign,now()+interval '1 minute','123456','business-1','mock');
 update public.jobs set run_at=now()-interval '1 second' where type='campaign_send';
 v_job:=public.claim_campaign_job(60);
 v_prepared:=public.prepare_campaign_send_with_policy((v_job->>'job_id')::uuid,(v_job->>'lease_token')::uuid,1000,24);
 if v_prepared->>'action'<>'send' then raise exception 'preview/dispatch mismatch: %',v_prepared; end if;
 v_result:=app_private.evaluate_communication_policy('bb000000-0000-4000-8000-0000000000d2',null,
  'mock','promotion','dd000000-0000-4000-8000-0000000000d2','123456',null,'business-1',now());
 if v_result->>'reason'<>'COOLDOWN' or (v_result->>'nextAt')::timestamptz<=now() then
  raise exception 'proactive cooldown absent: %',v_result; end if;
end $$;
do $$ declare v_result jsonb; v_at timestamptz:=now();
begin
 update public.communication_policy_settings set proactive_cooldown_hours=0,proactive_customer_daily_cap=1;
 v_result:=app_private.evaluate_communication_policy('bb000000-0000-4000-8000-0000000000d2',null,
  'mock','promotion','dd000000-0000-4000-8000-0000000000d2','123456',null,'business-1',v_at);
 if v_result->>'reason'<>'CUSTOMER_FREQUENCY_CAP' or
   (v_result->>'nextAt')::timestamptz<=v_at then raise exception 'frequency mismatch: %',v_result; end if;
 update public.messages set failure_code='UNCERTAIN' where campaign_recipient_id is not null;
 v_result:=app_private.evaluate_communication_policy('bb000000-0000-4000-8000-0000000000d2',null,
  'mock','promotion','dd000000-0000-4000-8000-0000000000d2','123456',null,'business-1',v_at);
 if v_result->>'reason'<>'CUSTOMER_FREQUENCY_CAP' then raise exception 'uncertain not counted: %',v_result; end if;
 update public.messages set communication_purpose=null where campaign_recipient_id is not null;
 v_result:=app_private.evaluate_communication_policy('bb000000-0000-4000-8000-0000000000d2',null,
  'mock','promotion','dd000000-0000-4000-8000-0000000000d2','123456',null,'business-1',v_at);
 if v_result->>'reason'<>'CUSTOMER_FREQUENCY_CAP' then raise exception 'legacy null not counted: %',v_result; end if;
 update public.messages set created_at=now()-interval '2 days' where campaign_recipient_id is not null;
 v_result:=app_private.evaluate_communication_policy('bb000000-0000-4000-8000-0000000000d2',null,
  'mock','promotion','dd000000-0000-4000-8000-0000000000d2','123456',null,'business-1',v_at);
 if v_result->>'decision'<>'allowed' then raise exception 'reactive mixed history blocked: %',v_result; end if;
 update public.communication_policy_settings set proactive_cooldown_hours=24,proactive_customer_daily_cap=3;
 perform public.save_customer_contact_preferences('bb000000-0000-4000-8000-0000000000d2',
  'UTC',array[((extract(isodow from now() at time zone 'UTC')::integer)%7+1)::smallint],
  '00:00','23:59:59.999999','aa000000-0000-4000-8000-0000000000d2');
 v_result:=app_private.evaluate_communication_policy('bb000000-0000-4000-8000-0000000000d2',null,
  'mock','promotion','dd000000-0000-4000-8000-0000000000d2','123456',null,'business-1',v_at);
 if v_result->>'reason'<>'CONTACT_HOURS' or (v_result->>'nextAt')::timestamptz<=v_at then
  raise exception 'contact preference not enforced: %',v_result; end if;
end $$;
rollback;
