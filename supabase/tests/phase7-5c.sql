begin;
insert into auth.users(id,email) values
 ('aa000000-0000-4000-8000-0000000000c1','policy-admin@example.invalid'),
 ('aa000000-0000-4000-8000-0000000000c2','policy-agent@example.invalid');
insert into public.staff_profiles(user_id,display_name,role) values
 ('aa000000-0000-4000-8000-0000000000c1','Policy Admin','admin'),
 ('aa000000-0000-4000-8000-0000000000c2','Policy Agent','agent');
insert into public.customers(id,phone_e164,display_name,is_test) values
 ('bb000000-0000-4000-8000-0000000000c1','+15550000301','Marketing Test',true),
 ('bb000000-0000-4000-8000-0000000000c2','+15550000302','Revoked Test',true),
 ('bb000000-0000-4000-8000-0000000000c3','+15550000303','Eligible Test',true),
 ('bb000000-0000-4000-8000-0000000000c4','+15550000304','Capacity Test',true),
 ('bb000000-0000-4000-8000-0000000000c5','+15550000305','Window Test',true);
insert into public.communication_consent_events(customer_id,decision,source,evidence_reference,occurred_at)
select id,'granted','test','policy-fixture-'||id::text,now()-interval '1 day'
  from public.customers where id in (
    'bb000000-0000-4000-8000-0000000000c1',
    'bb000000-0000-4000-8000-0000000000c2',
    'bb000000-0000-4000-8000-0000000000c3',
    'bb000000-0000-4000-8000-0000000000c4',
    'bb000000-0000-4000-8000-0000000000c5');
insert into public.conversations(id,customer_id,business_phone_number_id) values
 ('cc000000-0000-4000-8000-0000000000c1','bb000000-0000-4000-8000-0000000000c1','123456'),
 ('cc000000-0000-4000-8000-0000000000c2','bb000000-0000-4000-8000-0000000000c2','123456'),
 ('cc000000-0000-4000-8000-0000000000c3','bb000000-0000-4000-8000-0000000000c3','123456'),
 ('cc000000-0000-4000-8000-0000000000c4','bb000000-0000-4000-8000-0000000000c4','123456'),
 ('cc000000-0000-4000-8000-0000000000c5','bb000000-0000-4000-8000-0000000000c5','123456');
insert into public.whatsapp_templates(id,business_account_id,provider_template_id,name,
 language_code,category,approval_status,components,synced_at) values
 ('dd000000-0000-4000-8000-0000000000c1','business-1','promo-c','promo','en',
   'marketing','approved','[]',now()),
 ('dd000000-0000-4000-8000-0000000000c2','business-1','utility-c','support','en',
   'utility','approved','[]',now());
update public.communication_policy_settings set default_contact_start='00:00',
  default_contact_end='23:59:59.999999',proactive_cooldown_hours=24,
  proactive_customer_daily_cap=3,proactive_daily_cap=1000,operational_daily_cap=1000;

do $$ declare v_result jsonb;
begin
 v_result:=public.get_customer_contact_preferences('bb000000-0000-4000-8000-0000000000c3');
 if v_result->>'effectiveTimezone'<>'Asia/Kolkata' or v_result->>'timezone' is not null then
   raise exception 'default timezone incorrect: %',v_result; end if;
 v_result:=public.save_customer_contact_preferences(
   'bb000000-0000-4000-8000-0000000000c3','Asia/Kathmandu',
   array[1,3,5]::smallint[],'09:00','18:00',
   'aa000000-0000-4000-8000-0000000000c1');
 if v_result->>'timezone'<>'Asia/Kathmandu' or not exists(
   select 1 from public.customer_activities where customer_id='bb000000-0000-4000-8000-0000000000c3'
     and actor_id='aa000000-0000-4000-8000-0000000000c1'
     and activity_type='preferences_updated' and details->>'communication'='true') then
   raise exception 'preference audit missing'; end if;
 begin
   perform public.save_customer_contact_preferences(
     'bb000000-0000-4000-8000-0000000000c3','Mars/Olympus',
     array[1]::smallint[],'09:00','18:00',
     'aa000000-0000-4000-8000-0000000000c1');
   raise exception 'invalid timezone accepted';
 exception when invalid_parameter_value then null; end;
 begin
   perform public.save_customer_contact_preferences(
     'bb000000-0000-4000-8000-0000000000c3','UTC',
     array[1]::smallint[],'20:00','09:00',
     'aa000000-0000-4000-8000-0000000000c1');
   raise exception 'overnight window accepted';
 exception when check_violation then null; end;
 begin
   perform public.save_customer_contact_preferences(
     'bb000000-0000-4000-8000-0000000000c3','UTC',
     array[0]::smallint[],'09:00','18:00',
     'aa000000-0000-4000-8000-0000000000c1');
   raise exception 'invalid day accepted';
 exception when check_violation then null; end;
 begin
   perform public.save_customer_contact_preferences(
     'bb000000-0000-4000-8000-0000000000c3',null,null,null,null,
     'aa000000-0000-4000-8000-0000000000c2');
   raise exception 'agent updated preferences';
 exception when sqlstate 'P0001' then null; end;
 if app_private.next_contact_at('bb000000-0000-4000-8000-0000000000c3',
     '2026-12-14T02:00:00Z')<>'2026-12-14T03:15:00Z'::timestamptz then
   raise exception 'Kathmandu before-window calculation incorrect'; end if;
 if app_private.next_contact_at('bb000000-0000-4000-8000-0000000000c3',
     '2026-12-14T05:00:00Z')<>'2026-12-14T05:00:00Z'::timestamptz then
   raise exception 'inside-window calculation incorrect'; end if;
 if app_private.next_contact_at('bb000000-0000-4000-8000-0000000000c3',
     '2026-12-14T14:00:00Z')<>'2026-12-16T03:15:00Z'::timestamptz then
   raise exception 'disallowed day calculation incorrect'; end if;
 perform public.save_customer_contact_preferences(
   'bb000000-0000-4000-8000-0000000000c3','America/New_York',
   array[1,2,3,4,5,6,7]::smallint[],'09:00','18:00',
   'aa000000-0000-4000-8000-0000000000c1');
 if app_private.next_contact_at('bb000000-0000-4000-8000-0000000000c3',
     '2026-03-08T12:00:00Z')<>'2026-03-08T13:00:00Z'::timestamptz then
   raise exception 'DST contact window conversion incorrect'; end if;
 perform public.save_customer_contact_preferences(
   'bb000000-0000-4000-8000-0000000000c3','Asia/Kathmandu',
   array[1,3,5]::smallint[],'09:00','18:00',
   'aa000000-0000-4000-8000-0000000000c1');
end $$;

insert into public.webhook_events(dedupe_key,event_type,payload) values
 ('in:marketing-c','inbound','{"restriction":"marketing_opt_out"}'),
 ('in:global-c','inbound','{"restriction":"global_opt_out"}');
insert into public.messages(conversation_id,customer_id,direction,sender_type,
 message_type,status,provider_message_id,provider_occurred_at,body) values
 ('cc000000-0000-4000-8000-0000000000c1','bb000000-0000-4000-8000-0000000000c1',
  'inbound','customer','text','received','marketing-c',now(),'Stop promotions'),
 ('cc000000-0000-4000-8000-0000000000c2','bb000000-0000-4000-8000-0000000000c2',
  'inbound','customer','text','received','global-c',now(),'STOP'),
 ('cc000000-0000-4000-8000-0000000000c3','bb000000-0000-4000-8000-0000000000c3',
  'inbound','customer','text','received','inquiry-c',now(),'Can you help?'),
 ('cc000000-0000-4000-8000-0000000000c4','bb000000-0000-4000-8000-0000000000c4',
  'inbound','customer','text','received','inquiry-d',now(),'Can you help?');
do $$ declare v_result jsonb;
begin
 begin
   perform public.reserve_whatsapp_message('bb000000-0000-4000-8000-0000000000c1',
     '123456','dd000000-0000-4000-8000-0000000000c1',null,
     'marketing-block-c','aa000000-0000-4000-8000-0000000000c1','mock','a');
   raise exception 'marketing restriction bypassed';
 exception when sqlstate 'P0001' then null; end;
 v_result:=public.reserve_whatsapp_message('bb000000-0000-4000-8000-0000000000c1',
   '123456','dd000000-0000-4000-8000-0000000000c2',null,
   'utility-support-c','aa000000-0000-4000-8000-0000000000c1','mock','b');
 if v_result->>'created'<>'true' then raise exception 'utility support blocked'; end if;
 begin
   perform public.reserve_whatsapp_message('bb000000-0000-4000-8000-0000000000c2',
     '123456','dd000000-0000-4000-8000-0000000000c2',null,
     'global-block-c','aa000000-0000-4000-8000-0000000000c1','mock','c');
   raise exception 'global revocation bypassed';
 exception when sqlstate 'P0001' then null; end;
 v_result:=public.reserve_whatsapp_message('bb000000-0000-4000-8000-0000000000c3',
   '123456',null,'Support response','support-reply-c',
   'aa000000-0000-4000-8000-0000000000c1','mock','d');
 if v_result->>'created'<>'true' then raise exception 'reactive response blocked'; end if;
 if not exists(select 1 from public.messages where send_key='support-reply-c'
   and communication_purpose='reactive_support') then raise exception 'purpose not derived'; end if;
 begin
   perform public.reserve_whatsapp_message('bb000000-0000-4000-8000-0000000000c5',
     '123456',null,'Outside window','outside-window-c',
     'aa000000-0000-4000-8000-0000000000c1','mock','window-text');
   raise exception 'text outside service window accepted';
 exception when sqlstate 'P0001' then null; end;
 v_result:=public.reserve_whatsapp_message_with_policy(
   'bb000000-0000-4000-8000-0000000000c5','123456',
   'dd000000-0000-4000-8000-0000000000c2',null,'utility-outside-window-c',
   'aa000000-0000-4000-8000-0000000000c1','mock','window-template','business-1');
 if v_result->>'created'<>'true' or not exists(select 1 from public.messages
   where send_key='utility-outside-window-c' and communication_purpose='follow_up') then
   raise exception 'utility template outside window blocked'; end if;
 v_result:=public.reserve_whatsapp_message_with_policy(
   'bb000000-0000-4000-8000-0000000000c5','123456',
   'dd000000-0000-4000-8000-0000000000c2',null,'utility-outside-window-c',
   'aa000000-0000-4000-8000-0000000000c1','mock','window-template','other-account');
 if v_result->>'created'<>'false' then
   raise exception 'idempotent replay was not preserved'; end if;
end $$;

-- Preview is read-only and reports contact-hour deferral. Dispatch rechecks
-- preference changes after scheduling, then reserves exactly one campaign send.
insert into public.segments(id,name) values
 ('ee000000-0000-4000-8000-0000000000c1','Policy target');
insert into public.segment_customers(segment_id,customer_id) values
 ('ee000000-0000-4000-8000-0000000000c1','bb000000-0000-4000-8000-0000000000c4');
do $$ declare v_tomorrow smallint; v_campaign uuid; v_preview jsonb;
  v_job jsonb; v_prepared jsonb; v_id uuid;
begin
 v_tomorrow:=((extract(isodow from now() at time zone 'UTC')::integer+1)%7+1)::smallint;
 perform public.save_customer_contact_preferences(
   'bb000000-0000-4000-8000-0000000000c4','UTC',array[v_tomorrow],
   '00:00','23:59:59.999999','aa000000-0000-4000-8000-0000000000c1');
 v_campaign:=public.save_campaign_with_relevance(null,'Policy campaign',
   'ee000000-0000-4000-8000-0000000000c1',
   'dd000000-0000-4000-8000-0000000000c1','{}'::jsonb,
   'aa000000-0000-4000-8000-0000000000c1',null);
 v_preview:=public.preview_campaign_with_policy(v_campaign,'mock',1000,24);
 if (v_preview->>'eligibleNow')::integer<>0 or
   (v_preview->>'deferredNow')::integer<>1 or
   exists(select 1 from public.campaign_recipients where campaign_id=v_campaign) then
   raise exception 'preview counts or read-only behaviour incorrect: %',v_preview; end if;
 perform public.schedule_campaign(v_campaign,now()+interval '1 minute','123456','business-1','mock');
 update public.jobs set run_at=now()-interval '1 second' where type='campaign_send';
 v_job:=public.claim_campaign_job(60); v_id:=(v_job->>'job_id')::uuid;
 v_prepared:=public.prepare_campaign_send_with_policy(v_id,
   (v_job->>'lease_token')::uuid,1000,24);
 if v_prepared->>'action'<>'deferred' or v_prepared->>'reason'<>'CONTACT_HOURS'
   or not exists(select 1 from public.jobs where id=v_id and status='queued'
     and run_at>now()+interval '1 minute' and attempts=0) then
   raise exception 'campaign contact deferral failed: %',v_prepared; end if;
 perform public.save_customer_contact_preferences(
   'bb000000-0000-4000-8000-0000000000c4','Asia/Kolkata',
   array[1,2,3,4,5,6,7]::smallint[],'00:00','23:59:59.999999',
   'aa000000-0000-4000-8000-0000000000c1');
 update public.jobs set run_at=now()-interval '1 second' where id=v_id;
 v_job:=public.claim_campaign_job(60);
 v_prepared:=public.prepare_campaign_send_with_policy(v_id,
   (v_job->>'lease_token')::uuid,1000,24);
 if v_prepared->>'action'<>'send' or (select count(*) from public.messages
   where campaign_recipient_id=(select id from public.campaign_recipients
     where campaign_id=v_campaign))<>1 then
   raise exception 'campaign revalidation/send failed: %',v_prepared; end if;
 if (public.reserve_whatsapp_message('bb000000-0000-4000-8000-0000000000c4',
   '123456',null,'Reactive help','reactive-after-campaign-c',
   'aa000000-0000-4000-8000-0000000000c1','mock','e')->>'created')<>'true' then
   raise exception 'reactive response after campaign blocked'; end if;
end $$;

insert into public.follow_ups(id,customer_id,reason,due_at,engagement_source_message_id,
 engagement_template_id,engagement_phone_number_id,engagement_context) values
 ('ff000000-0000-4000-8000-0000000000c3','bb000000-0000-4000-8000-0000000000c3',
  'ENGAGEMENT_FOLLOW_UP',now()-interval '1 minute',
  (select id from public.messages where provider_message_id='inquiry-c'),
  'dd000000-0000-4000-8000-0000000000c2','123456','your enquiry');
insert into public.jobs(type,idempotency_key,payload,follow_up_id,run_at,max_attempts)
values('engagement_follow_up','policy-follow-up-c',
  '{"mode":"mock","business_account_id":"business-1"}',
  'ff000000-0000-4000-8000-0000000000c3',now()-interval '1 second',5);
do $$ declare v_job jsonb; v_prepared jsonb;
begin
 v_job:=public.claim_engagement_follow_up_job(60);
 v_prepared:=public.prepare_engagement_follow_up_with_policy(
   (v_job->>'job_id')::uuid,(v_job->>'lease_token')::uuid,1000,24,3);
 if v_prepared->>'action'<>'deferred' or
   not exists(select 1 from public.jobs where id=(v_job->>'job_id')::uuid
     and status='queued' and attempts=0 and run_at>now()+interval '1 minute') then
   raise exception 'follow-up deferral failed: %',v_prepared; end if;
end $$;
do $$ declare v_job jsonb; v_prepared jsonb; v_id uuid;
begin
 update public.communication_policy_settings set proactive_cooldown_hours=0;
 perform public.save_customer_contact_preferences(
   'bb000000-0000-4000-8000-0000000000c3','Asia/Kolkata',
   array[1,2,3,4,5,6,7]::smallint[],'00:00','23:59:59.999999',
   'aa000000-0000-4000-8000-0000000000c1');
 update public.jobs set run_at=now()-interval '1 second'
   where follow_up_id='ff000000-0000-4000-8000-0000000000c3';
 v_job:=public.claim_engagement_follow_up_job(60); v_id:=(v_job->>'job_id')::uuid;
 v_prepared:=public.prepare_engagement_follow_up_with_policy(v_id,
   (v_job->>'lease_token')::uuid,1000,24,3);
 if v_prepared->>'action'<>'send' then
   raise exception 'follow-up preference revalidation failed: %',v_prepared; end if;
 v_prepared:=public.prepare_engagement_follow_up_with_policy(v_id,
   (v_job->>'lease_token')::uuid,1000,24,3);
 if v_prepared->>'action'<>'already_reserved' or
   (select count(*) from public.messages where send_key=
     'engagement-follow-up:ff000000-0000-4000-8000-0000000000c3')<>1 then
   raise exception 'duplicate follow-up reservation: %',v_prepared; end if;
 update public.communication_policy_settings set proactive_cooldown_hours=24;
end $$;
do $$ declare v_result jsonb;
begin
 update public.communication_policy_settings set proactive_cooldown_hours=0,
   proactive_customer_daily_cap=1,operational_daily_cap=1000;
 v_result:=app_private.evaluate_communication_policy(
   'bb000000-0000-4000-8000-0000000000c3',
   'cc000000-0000-4000-8000-0000000000c3','mock','promotion',
   'dd000000-0000-4000-8000-0000000000c1','123456',null,'business-1',now());
 if v_result->>'decision'<>'deferred' or
   v_result->>'reason'<>'CUSTOMER_FREQUENCY_CAP' then
   raise exception 'customer frequency cap missing: %',v_result; end if;
 update public.communication_policy_settings set proactive_customer_daily_cap=100,
   proactive_daily_cap=1;
 v_result:=app_private.evaluate_communication_policy(
   'bb000000-0000-4000-8000-0000000000c3',
   'cc000000-0000-4000-8000-0000000000c3','mock','promotion',
   'dd000000-0000-4000-8000-0000000000c1','123456',null,'business-1',now());
 if v_result->>'decision'<>'deferred' or
   v_result->>'reason'<>'PROACTIVE_DAILY_CAP' then
   raise exception 'shared proactive cap missing: %',v_result; end if;
 update public.communication_policy_settings set proactive_cooldown_hours=24,
   proactive_customer_daily_cap=3,proactive_daily_cap=1000;
end $$;
insert into public.segments(id,name) values
 ('ee000000-0000-4000-8000-0000000000c5','Consent change target');
insert into public.segment_customers(segment_id,customer_id) values
 ('ee000000-0000-4000-8000-0000000000c5','bb000000-0000-4000-8000-0000000000c5');
do $$ declare v_campaign uuid; v_job jsonb; v_prepared jsonb;
begin
 v_campaign:=public.save_campaign_with_relevance(null,'Consent change campaign',
   'ee000000-0000-4000-8000-0000000000c5',
   'dd000000-0000-4000-8000-0000000000c1','{}'::jsonb,
   'aa000000-0000-4000-8000-0000000000c1',null);
 perform public.schedule_campaign(v_campaign,now()+interval '1 minute','123456','business-1','mock');
 perform public.record_customer_consent('bb000000-0000-4000-8000-0000000000c5',
   'revoked','customer_request','after-schedule-c',now(),
   'aa000000-0000-4000-8000-0000000000c1');
 update public.jobs set run_at=now()-interval '1 second' where type='campaign_send'
   and payload->>'recipient_id'=(select id::text from public.campaign_recipients
     where campaign_id=v_campaign);
 v_job:=public.claim_campaign_job(60);
 v_prepared:=public.prepare_campaign_send_with_policy((v_job->>'job_id')::uuid,
   (v_job->>'lease_token')::uuid,1000,24);
 if v_prepared->>'action'<>'skipped' or
   v_prepared->>'reason'<>'CONSENT_REQUIRED' then
   raise exception 'post-schedule revocation ignored: %',v_prepared; end if;
end $$;

-- Reactive human support remains available outside proactive hours; ownership
-- and the existing service window are still checked.
do $$ declare v_result jsonb; v_tomorrow smallint;
begin
 v_tomorrow:=(extract(isodow from now() at time zone 'UTC')::integer%7+1)::smallint;
 perform public.save_customer_contact_preferences(
   'bb000000-0000-4000-8000-0000000000c1','UTC',array[v_tomorrow],
   '09:00','10:00','aa000000-0000-4000-8000-0000000000c1');
 update public.conversations set automation_mode='human',
   assigned_to='aa000000-0000-4000-8000-0000000000c2'
   where id='cc000000-0000-4000-8000-0000000000c1';
 v_result:=public.reserve_conversation_reply(
   'cc000000-0000-4000-8000-0000000000c1',
   'aa000000-0000-4000-8000-0000000000c2','Support remains available',
   'human-reply-c','mock','human-c','123456');
 if v_result->>'created'<>'true' or not exists(select 1 from public.messages
   where send_key='human-reply-c' and communication_purpose='human_reply') then
   raise exception 'human support blocked by proactive hours'; end if;
 v_result:=app_private.evaluate_communication_policy(
   'bb000000-0000-4000-8000-0000000000c1',
   'cc000000-0000-4000-8000-0000000000c1','mock','promotion',
   'dd000000-0000-4000-8000-0000000000c1','123456',null,'business-1',now());
 if v_result->>'reason'<>'HUMAN_TAKEOVER' then
   raise exception 'human ownership not enforced: %',v_result; end if;
 v_result:=app_private.evaluate_communication_policy(
   'bb000000-0000-4000-8000-0000000000c4',
   'cc000000-0000-4000-8000-0000000000c4','mock','promotion',
   'dd000000-0000-4000-8000-0000000000c1','123456',null,'business-1',now());
 if v_result->>'decision'<>'deferred' or v_result->>'reason'<>'COOLDOWN' then
   raise exception 'cross-mechanism cooldown missing: %',v_result; end if;
 begin
   perform public.reserve_whatsapp_message('bb000000-0000-4000-8000-0000000000c4',
     '123456','dd000000-0000-4000-8000-0000000000c1',null,
     'direct-promo-c','aa000000-0000-4000-8000-0000000000c1','mock','g');
   raise exception 'direct marketing bypassed campaign cooldown';
 exception when sqlstate 'P0001' then null; end;
 begin
   perform public.reserve_whatsapp_message('bb000000-0000-4000-8000-0000000000c3',
     '123456','dd000000-0000-4000-8000-0000000000c2',null,
     'wrong-mode-c','aa000000-0000-4000-8000-0000000000c1','live','h');
   raise exception 'mock/live isolation bypassed';
 exception when sqlstate 'P0001' then null; end;
 begin
   perform public.reserve_whatsapp_message_with_policy(
     'bb000000-0000-4000-8000-0000000000c3','123456',
     'dd000000-0000-4000-8000-0000000000c2',null,'wrong-account-c',
     'aa000000-0000-4000-8000-0000000000c1','mock','i','other-account');
   raise exception 'direct template account mismatch accepted';
 exception when sqlstate 'P0001' then null; end;
end $$;

insert into public.webhook_events(dedupe_key,event_type,payload) values
 ('in:hold-c','inbound','{"restriction":"marketing_hold"}');
insert into public.messages(conversation_id,customer_id,direction,sender_type,
 message_type,status,provider_message_id,provider_occurred_at,body) values
 ('cc000000-0000-4000-8000-0000000000c4','bb000000-0000-4000-8000-0000000000c4',
  'inbound','customer','text','received','hold-c',now(),'Too many messages');
do $$ declare v_result jsonb;
begin
 v_result:=app_private.evaluate_communication_policy(
   'bb000000-0000-4000-8000-0000000000c4',
   'cc000000-0000-4000-8000-0000000000c4','mock','promotion',
   'dd000000-0000-4000-8000-0000000000c1','123456',null,'business-1',now());
 if v_result->>'reason'<>'MARKETING_RESTRICTED' then
   raise exception 'marketing hold bypassed: %',v_result; end if;
 update public.customers set status='archived'
   where id='bb000000-0000-4000-8000-0000000000c4';
 v_result:=app_private.evaluate_communication_policy(
   'bb000000-0000-4000-8000-0000000000c4',
   'cc000000-0000-4000-8000-0000000000c4','mock','reactive_support',null,
   '123456','aa000000-0000-4000-8000-0000000000c1',null,now());
 if v_result->>'reason'<>'CUSTOMER_INELIGIBLE' then
   raise exception 'archived customer eligible: %',v_result; end if;
end $$;

do $$ declare v_count integer; v_result jsonb;
begin
 update public.messages set failure_code='UNCERTAIN'
   where direction='outbound' and send_key like 'campaign:%' and status='queued';
 select count(*) into v_count from public.messages where direction='outbound'
   and send_mode='mock' and created_at>=date_trunc('day',now());
 update public.communication_policy_settings set operational_daily_cap=v_count;
 v_result:=app_private.evaluate_communication_policy(
   'bb000000-0000-4000-8000-0000000000c3',
   'cc000000-0000-4000-8000-0000000000c3','mock','reactive_support',null,
   '123456','aa000000-0000-4000-8000-0000000000c1',null,now());
 if v_result->>'reason'<>'OPERATIONAL_DAILY_CAP' then
   raise exception 'shared capacity ignored: %',v_result; end if;
 begin
   perform public.reserve_whatsapp_message('bb000000-0000-4000-8000-0000000000c3',
     '123456',null,'Another reply','capacity-block-c',
     'aa000000-0000-4000-8000-0000000000c1','mock','f');
   raise exception 'direct reservation exceeded shared capacity';
 exception when sqlstate 'P0001' then null; end;
end $$;
insert into public.segments(id,name) values
 ('ee000000-0000-4000-8000-0000000000c3','Capacity target');
insert into public.segment_customers(segment_id,customer_id) values
 ('ee000000-0000-4000-8000-0000000000c3','bb000000-0000-4000-8000-0000000000c3');
do $$ declare v_campaign uuid; v_job jsonb; v_prepared jsonb;
begin
 update public.communication_policy_settings set proactive_cooldown_hours=0,
   proactive_customer_daily_cap=100;
 v_campaign:=public.save_campaign_with_relevance(null,'Capacity campaign',
   'ee000000-0000-4000-8000-0000000000c3',
   'dd000000-0000-4000-8000-0000000000c1','{}'::jsonb,
   'aa000000-0000-4000-8000-0000000000c1',null);
 perform public.schedule_campaign(v_campaign,now()+interval '1 minute','123456','business-1','mock');
 update public.jobs set run_at=now()-interval '1 second' where type='campaign_send'
   and payload->>'recipient_id'=(select id::text from public.campaign_recipients
     where campaign_id=v_campaign);
 v_job:=public.claim_campaign_job(60);
 v_prepared:=public.prepare_campaign_send_with_policy((v_job->>'job_id')::uuid,
   (v_job->>'lease_token')::uuid,1000,24);
 if v_prepared->>'action'<>'deferred' or
   v_prepared->>'reason'<>'OPERATIONAL_DAILY_CAP' or
   not exists(select 1 from public.jobs where id=(v_job->>'job_id')::uuid
     and status='queued' and attempts=0 and run_at>now()+interval '1 minute') then
   raise exception 'capacity deferral failed: %',v_prepared; end if;
end $$;
do $$ declare v_day smallint; v_campaign uuid; v_job jsonb; v_prepared jsonb;
begin
 update public.communication_policy_settings set operational_daily_cap=1000,
   max_deferral_days=1;
 v_day:=((extract(isodow from now() at time zone 'UTC')::integer+1)%7+1)::smallint;
 perform public.save_customer_contact_preferences(
   'bb000000-0000-4000-8000-0000000000c3','UTC',array[v_day],
   '00:00','23:59:59.999999','aa000000-0000-4000-8000-0000000000c1');
 v_campaign:=public.save_campaign_with_relevance(null,'Deferral bound campaign',
   'ee000000-0000-4000-8000-0000000000c3',
   'dd000000-0000-4000-8000-0000000000c1','{}'::jsonb,
   'aa000000-0000-4000-8000-0000000000c1',null);
 perform public.schedule_campaign(v_campaign,now()+interval '1 minute','123456','business-1','mock');
 update public.jobs set run_at=now()-interval '1 second' where type='campaign_send'
   and payload->>'recipient_id'=(select id::text from public.campaign_recipients
     where campaign_id=v_campaign);
 v_job:=public.claim_campaign_job(60);
 v_prepared:=public.prepare_campaign_send_with_policy((v_job->>'job_id')::uuid,
   (v_job->>'lease_token')::uuid,1000,24);
 if v_prepared->>'action'<>'skipped' or
   v_prepared->>'reason'<>'DEFERRAL_LIMIT' or
   not exists(select 1 from public.campaigns where id=v_campaign
     and status='completed') then
   raise exception 'bounded deferral not terminal: %',v_prepared; end if;
 update public.communication_policy_settings set max_deferral_days=30;
end $$;
set local role authenticated;
do $$ begin
 begin
   perform public.save_customer_contact_preferences(
     'bb000000-0000-4000-8000-0000000000c3',null,null,null,null,
     'aa000000-0000-4000-8000-0000000000c1');
   raise exception 'authenticated preference update accepted';
 exception when insufficient_privilege then null; end;
 begin
   perform public.prepare_campaign_send_with_policy(gen_random_uuid(),gen_random_uuid(),1000,24);
   raise exception 'authenticated dispatch preparation accepted';
 exception when insufficient_privilege then null; end;
end $$;
reset role;
update public.communication_policy_settings set operational_daily_cap=1000;
set local role service_role;
do $$ declare v_result jsonb; v_campaign uuid;
begin
 begin
   perform public.reserve_whatsapp_message('bb000000-0000-4000-8000-0000000000c3',
     '123456',null,'Bypass','legacy-rpc-c',
     'aa000000-0000-4000-8000-0000000000c1','mock','legacy');
   raise exception 'legacy direct RPC remains service accessible';
 exception when insufficient_privilege then null; end;
 v_result:=public.reserve_conversation_reply(
   'cc000000-0000-4000-8000-0000000000c1',
   'aa000000-0000-4000-8000-0000000000c2','Authorized support',
   'service-role-reply-c','mock','service-role-reply','123456');
 if v_result->>'created'<>'true' then
   raise exception 'service-role manual reply failed after grant tightening'; end if;
 select id into v_campaign from public.campaigns where name='Capacity campaign';
 perform public.preview_campaign_with_policy(v_campaign,'mock',1000,24);
end $$;
reset role;
rollback;
