begin;
insert into public.customers(id,phone_e164,display_name,is_test) values
  ('aa000000-0000-4000-8000-000000000071','+15550000071','Test Customer',true);
insert into public.communication_consent_events(customer_id,decision,source,evidence_reference,occurred_at)
  values('aa000000-0000-4000-8000-000000000071','granted','test','phase7',now()-interval '1 day');
insert into public.conversations(id,customer_id,business_phone_number_id)
  values('bb000000-0000-4000-8000-000000000071','aa000000-0000-4000-8000-000000000071','123456');
insert into public.messages(id,conversation_id,customer_id,direction,sender_type,message_type,status,
  provider_message_id,provider_occurred_at,body)
  values('cc000000-0000-4000-8000-000000000071','bb000000-0000-4000-8000-000000000071',
    'aa000000-0000-4000-8000-000000000071','inbound','customer','text','received',
    'phase7-in-1',now(),'Please have a person call me');
set local role service_role;
do $$ declare v_version bigint; v_result jsonb;
begin
  select version into v_version from public.conversations
    where id='bb000000-0000-4000-8000-000000000071';
  v_result:=public.apply_engagement_decision('bb000000-0000-4000-8000-000000000071',
    'cc000000-0000-4000-8000-000000000071',v_version,'handoff',array['HUMAN_REQUEST'],
    'Customer requested an agent.',null,null,'mock');
  if v_result->>'action'<>'handoff' or not exists(select 1 from public.conversations
    where id='bb000000-0000-4000-8000-000000000071' and automation_mode='human') then
    raise exception 'handoff failed'; end if;
  if (select count(*) from public.conversation_handoffs where closed_at is null)<>1 then
    raise exception 'handoff missing'; end if;
  if public.apply_engagement_decision('bb000000-0000-4000-8000-000000000071',
    'cc000000-0000-4000-8000-000000000071',v_version,'handoff',array['HUMAN_REQUEST'],
    'Customer requested an agent.',null,null,'mock')->>'id' is distinct from v_result->>'id' then
    raise exception 'decision not idempotent'; end if;
end $$;
insert into public.customers(id,phone_e164,display_name,is_test) values
  ('aa000000-0000-4000-8000-000000000075','+15550000075','No Consent Customer',true);
insert into public.conversations(id,customer_id,business_phone_number_id)
  values('bb000000-0000-4000-8000-000000000075','aa000000-0000-4000-8000-000000000075','123456');
insert into public.messages(id,conversation_id,customer_id,direction,sender_type,message_type,status,
  provider_message_id,provider_occurred_at,body)
  values('cc000000-0000-4000-8000-000000000075','bb000000-0000-4000-8000-000000000075',
    'aa000000-0000-4000-8000-000000000075','inbound','customer','text','received',
    'phase7-in-5',now(),'Please connect me to an agent');
do $$ declare v_version bigint; v_result jsonb;
begin
  select version into v_version from public.conversations
    where id='bb000000-0000-4000-8000-000000000075';
  v_result:=public.apply_engagement_decision('bb000000-0000-4000-8000-000000000075',
    'cc000000-0000-4000-8000-000000000075',v_version,'handoff',
    array['HUMAN_REQUEST'],'Customer requests a person.',null,null,'mock');
  if v_result->>'action'<>'handoff' then raise exception 'no-consent handoff failed'; end if;
end $$;
insert into public.customers(id,phone_e164,display_name,is_test) values
  ('aa000000-0000-4000-8000-000000000072','+15550000072','Follow-up Customer',true);
insert into public.communication_consent_events(customer_id,decision,source,evidence_reference,occurred_at)
  values('aa000000-0000-4000-8000-000000000072','granted','test','phase7-follow-up',now()-interval '1 day');
insert into public.whatsapp_templates(id,business_account_id,provider_template_id,name,language_code,
  category,approval_status,components,synced_at)
  values('dd000000-0000-4000-8000-000000000071','business-1','meta-template-1',
    'follow_up','en','utility','approved','[]',now());
insert into public.conversations(id,customer_id,business_phone_number_id)
  values('bb000000-0000-4000-8000-000000000072','aa000000-0000-4000-8000-000000000072','123456');
insert into public.messages(id,conversation_id,customer_id,direction,sender_type,message_type,status,
  provider_message_id,provider_occurred_at,body)
  values('cc000000-0000-4000-8000-000000000072','bb000000-0000-4000-8000-000000000072',
    'aa000000-0000-4000-8000-000000000072','inbound','customer','text','received',
    'phase7-in-2',now()-interval '2 days','Please follow up at 4 pm');
do $$ declare v_version bigint; v_result jsonb; v_job jsonb; v_prepared jsonb;
begin
  select version into v_version from public.conversations
    where id='bb000000-0000-4000-8000-000000000072';
  v_result:=public.apply_engagement_decision('bb000000-0000-4000-8000-000000000072',
    'cc000000-0000-4000-8000-000000000072',v_version,'follow_up',
    array['CUSTOMER_REQUESTED_TIME'],'chairs',now()+interval '1 minute',
    'dd000000-0000-4000-8000-000000000071','mock');
  if v_result->>'status'<>'scheduled' or v_result->>'follow_up_id' is null then
    raise exception 'follow-up not scheduled'; end if;
  update public.jobs set run_at=now()-interval '1 second'
    where follow_up_id=(v_result->>'follow_up_id')::uuid;
  v_job:=public.claim_engagement_follow_up_job(60);
  if v_job->>'job_id' is null then raise exception 'due job not claimed'; end if;
  v_prepared:=public.prepare_engagement_follow_up((v_job->>'job_id')::uuid,
    (v_job->>'lease_token')::uuid,1000,0);
  if v_prepared->>'action'<>'send' then raise exception 'send not prepared: %',v_prepared; end if;
  perform public.finish_engagement_follow_up((v_job->>'job_id')::uuid,
    (v_job->>'lease_token')::uuid,(v_prepared->>'message_id')::uuid,'wamid.phase7',null);
  if not exists(select 1 from public.follow_ups where id=(v_result->>'follow_up_id')::uuid
      and status='completed') then raise exception 'follow-up not completed'; end if;
  if public.claim_engagement_follow_up_job(60) is not null then
    raise exception 'completed job was claimed again'; end if;
  insert into public.messages(conversation_id,customer_id,direction,sender_type,message_type,status,
    provider_message_id,provider_occurred_at,body)
    values('bb000000-0000-4000-8000-000000000072',
      'aa000000-0000-4000-8000-000000000072','inbound','customer','text','received',
      'phase7-in-2b',now(),'Please follow up again');
  update public.messages set created_at=now()+interval '1 second'
    where provider_message_id='phase7-in-2b';
  select version into v_version from public.conversations
    where id='bb000000-0000-4000-8000-000000000072';
  v_result:=public.apply_engagement_decision('bb000000-0000-4000-8000-000000000072',
    (select id from public.messages where provider_message_id='phase7-in-2b'),
    v_version,'follow_up',array['CUSTOMER_REQUESTED_TIME'],'chairs',
    now()+interval '1 minute','dd000000-0000-4000-8000-000000000071','mock');
  update public.jobs set run_at=now()-interval '1 second'
    where follow_up_id=(v_result->>'follow_up_id')::uuid;
  v_job:=public.claim_engagement_follow_up_job(60);
  v_prepared:=public.prepare_engagement_follow_up((v_job->>'job_id')::uuid,
    (v_job->>'lease_token')::uuid,1000,0,1);
  if v_prepared->>'reason'<>'FREQUENCY_CAP' then
    raise exception 'per-customer cap missing: %',v_prepared; end if;
end $$;
-- A customer reply cancels a pending scheduled follow-up and its queued job.
insert into public.customers(id,phone_e164,display_name,is_test) values
  ('aa000000-0000-4000-8000-000000000073','+15550000073','Reply Customer',true);
insert into public.communication_consent_events(customer_id,decision,source,evidence_reference,occurred_at)
  values('aa000000-0000-4000-8000-000000000073','granted','test','phase7-reply',now()-interval '1 day');
insert into public.conversations(id,customer_id,business_phone_number_id)
  values('bb000000-0000-4000-8000-000000000073','aa000000-0000-4000-8000-000000000073','123456');
insert into public.messages(id,conversation_id,customer_id,direction,sender_type,message_type,status,
  provider_message_id,provider_occurred_at,body)
  values('cc000000-0000-4000-8000-000000000073','bb000000-0000-4000-8000-000000000073',
    'aa000000-0000-4000-8000-000000000073','inbound','customer','text','received',
    'phase7-in-3',now(),'Follow up tomorrow');
do $$ declare v_version bigint; v_result jsonb;
begin
  select version into v_version from public.conversations
    where id='bb000000-0000-4000-8000-000000000073';
  v_result:=public.apply_engagement_decision('bb000000-0000-4000-8000-000000000073',
    'cc000000-0000-4000-8000-000000000073',v_version,'follow_up',
    array['CUSTOMER_REQUESTED_TIME'],'chairs',now()+interval '1 day',
    'dd000000-0000-4000-8000-000000000071','mock');
  insert into public.messages(conversation_id,customer_id,direction,sender_type,message_type,status,
    provider_message_id,provider_occurred_at,body)
    values('bb000000-0000-4000-8000-000000000073',
      'aa000000-0000-4000-8000-000000000073','inbound','customer','text','received',
      'phase7-in-3b',now(),'I found the answer');
  if not exists(select 1 from public.follow_ups where id=(v_result->>'follow_up_id')::uuid
      and status='cancelled') or not exists(select 1 from public.jobs
      where follow_up_id=(v_result->>'follow_up_id')::uuid and status='cancelled') then
    raise exception 'customer reply did not cancel follow-up'; end if;
end $$;
insert into public.customers(id,phone_e164,display_name,is_test) values
  ('aa000000-0000-4000-8000-000000000077','+15550000077','Takeover Customer',true);
insert into public.communication_consent_events(customer_id,decision,source,evidence_reference,occurred_at)
  values('aa000000-0000-4000-8000-000000000077','granted','test','phase7-takeover',now()-interval '1 day');
insert into public.conversations(id,customer_id,business_phone_number_id)
  values('bb000000-0000-4000-8000-000000000077','aa000000-0000-4000-8000-000000000077','123456');
insert into public.messages(id,conversation_id,customer_id,direction,sender_type,message_type,status,
  provider_message_id,provider_occurred_at,body)
  values('cc000000-0000-4000-8000-000000000077','bb000000-0000-4000-8000-000000000077',
    'aa000000-0000-4000-8000-000000000077','inbound','customer','text','received',
    'phase7-in-7',now(),'Follow up tomorrow');
do $$ declare v_version bigint; v_result jsonb;
begin
  select version into v_version from public.conversations
    where id='bb000000-0000-4000-8000-000000000077';
  v_result:=public.apply_engagement_decision('bb000000-0000-4000-8000-000000000077',
    'cc000000-0000-4000-8000-000000000077',v_version,'follow_up',
    array['CUSTOMER_REQUESTED_TIME'],'chairs',now()+interval '1 day',
    'dd000000-0000-4000-8000-000000000071','mock');
  update public.conversations set automation_mode='human'
    where id='bb000000-0000-4000-8000-000000000077';
  if not exists(select 1 from public.follow_ups where id=(v_result->>'follow_up_id')::uuid
      and status='cancelled') or not exists(select 1 from public.jobs
      where follow_up_id=(v_result->>'follow_up_id')::uuid and status='cancelled') then
    raise exception 'takeover did not cancel follow-up'; end if;
end $$;
-- Opt-out after scheduling is checked again when the worker prepares a send.
insert into public.customers(id,phone_e164,display_name,is_test) values
  ('aa000000-0000-4000-8000-000000000074','+15550000074','Opt-out Customer',true);
insert into public.communication_consent_events(customer_id,decision,source,evidence_reference,occurred_at)
  values('aa000000-0000-4000-8000-000000000074','granted','test','phase7-opt-in',now()-interval '1 day');
insert into public.conversations(id,customer_id,business_phone_number_id)
  values('bb000000-0000-4000-8000-000000000074','aa000000-0000-4000-8000-000000000074','123456');
insert into public.messages(id,conversation_id,customer_id,direction,sender_type,message_type,status,
  provider_message_id,provider_occurred_at,body)
  values('cc000000-0000-4000-8000-000000000074','bb000000-0000-4000-8000-000000000074',
    'aa000000-0000-4000-8000-000000000074','inbound','customer','text','received',
    'phase7-in-4',now(),'Follow up tomorrow');
do $$ declare v_version bigint; v_result jsonb; v_job jsonb; v_recovered jsonb; v_prepared jsonb;
begin
  select version into v_version from public.conversations
    where id='bb000000-0000-4000-8000-000000000074';
  v_result:=public.apply_engagement_decision('bb000000-0000-4000-8000-000000000074',
    'cc000000-0000-4000-8000-000000000074',v_version,'follow_up',
    array['CUSTOMER_REQUESTED_TIME'],'chairs',now()+interval '1 minute',
    'dd000000-0000-4000-8000-000000000071','mock');
  update public.jobs set run_at=now()-interval '1 second'
    where follow_up_id=(v_result->>'follow_up_id')::uuid;
  v_job:=public.claim_engagement_follow_up_job(60);
  update public.jobs set lease_expires_at=now()-interval '1 second'
    where id=(v_job->>'job_id')::uuid;
  v_recovered:=public.claim_engagement_follow_up_job(60);
  if v_recovered->>'job_id' is distinct from v_job->>'job_id' or
    v_recovered->>'lease_token'=v_job->>'lease_token' then
    raise exception 'expired lease was not recovered'; end if;
  insert into public.communication_consent_events(customer_id,decision,source,evidence_reference,occurred_at)
    values('aa000000-0000-4000-8000-000000000074','revoked','test','phase7-opt-out',now());
  v_prepared:=public.prepare_engagement_follow_up((v_recovered->>'job_id')::uuid,
    (v_recovered->>'lease_token')::uuid,1000,0);
  if v_prepared->>'reason'<>'CONSENT_REQUIRED' or exists(select 1 from public.messages
      where send_key='engagement-follow-up:'||(v_result->>'follow_up_id')) then
    raise exception 'late opt-out did not suppress send'; end if;
end $$;
reset role;
insert into auth.users(id,email) values
  ('ee000000-0000-4000-8000-000000000071','phase7-admin@example.invalid');
insert into public.staff_profiles(user_id,display_name,role)
  values('ee000000-0000-4000-8000-000000000071','Phase 7 Admin','admin');
set local role service_role;
insert into public.whatsapp_templates(id,business_account_id,provider_template_id,name,
  language_code,category,approval_status,components,synced_at)
  values('dd000000-0000-4000-8000-000000000075','business-1','meta-template-5',
    'campaign_topic','en','marketing','approved','[]',now());
insert into public.segments(id,name) values
  ('ff000000-0000-4000-8000-000000000071','Phase 7 segment');
insert into public.segment_customers(segment_id,customer_id) values
  ('ff000000-0000-4000-8000-000000000071','aa000000-0000-4000-8000-000000000073');
do $$ declare v_campaign uuid; v_preview jsonb; v_job jsonb; v_prepared jsonb;
begin
  v_campaign:=public.save_campaign_with_relevance(null,'Chairs',
    'ff000000-0000-4000-8000-000000000071',
    'dd000000-0000-4000-8000-000000000075','{}'::jsonb,
    'ee000000-0000-4000-8000-000000000071','chairs');
  v_preview:=public.preview_campaign_with_engagement(v_campaign,'mock',1000,0);
  if (v_preview->>'engagementSuppressedNow')::integer<>1 or
    (v_preview->>'eligibleNow')::integer<>0 then
    raise exception 'irrelevant campaign preview incorrect: %',v_preview; end if;
  perform public.schedule_campaign(v_campaign,now()+interval '1 minute','123456','business-1','mock');
  update public.jobs set run_at=now()-interval '1 second' where type='campaign_send';
  v_job:=public.claim_campaign_job(60);
  v_prepared:=public.prepare_campaign_send_with_engagement((v_job->>'job_id')::uuid,
    (v_job->>'lease_token')::uuid,1000,0);
  if v_prepared->>'reason'<>'IRRELEVANT_CAMPAIGN' then
    raise exception 'irrelevant campaign was not suppressed: %',v_prepared; end if;
end $$;
do $$ declare v_follow_up uuid; v_job jsonb; v_attempt integer;
begin
  insert into public.follow_ups(customer_id,reason,due_at,engagement_source_message_id,
    engagement_template_id,engagement_phone_number_id,engagement_context)
    values('aa000000-0000-4000-8000-000000000075','ENGAGEMENT_FOLLOW_UP',now(),
      'cc000000-0000-4000-8000-000000000075',
      'dd000000-0000-4000-8000-000000000071','123456','your enquiry')
    returning id into v_follow_up;
  insert into public.jobs(type,idempotency_key,follow_up_id,run_at,max_attempts,payload)
    values('engagement_follow_up','phase7-permanent-failure',v_follow_up,now(),5,
      '{"mode":"mock"}'::jsonb);
  for v_attempt in 1..5 loop
    v_job:=public.claim_engagement_follow_up_job(60);
    if v_job->>'job_id' is null then raise exception 'retry job unavailable'; end if;
    perform public.fail_engagement_follow_up((v_job->>'job_id')::uuid,
      (v_job->>'lease_token')::uuid,'PREPARATION_FAILED');
    if v_attempt<5 then
      if not exists(select 1 from public.jobs where id=(v_job->>'job_id')::uuid
        and status='queued' and run_at>now()) then raise exception 'backoff missing'; end if;
      update public.jobs set run_at=now()-interval '1 second'
        where id=(v_job->>'job_id')::uuid;
    end if;
  end loop;
  if not exists(select 1 from public.jobs where id=(v_job->>'job_id')::uuid
      and status='failed' and last_error_code='PREPARATION_FAILED') or
    not exists(select 1 from public.follow_ups where id=v_follow_up and status='skipped') then
    raise exception 'permanent failure not tracked'; end if;
end $$;
rollback;
