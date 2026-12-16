do $$
declare v jsonb;
begin
  select public.analytics_report('overview','2026-12-01','2026-12-08') into v;
  if v#>>'{outreach,recipientRecords}' <> '0' or v#>>'{engagement,campaignResponseRate}' is not null
    or v#>>'{crm,cohortConversionRate}' is not null then
    raise exception 'empty analytics mismatch: %',v;
  end if;
  select public.analytics_report('trends','2026-12-01','2026-12-08') into v;
  if jsonb_array_length(v->'buckets')<>7 then raise exception 'trend buckets mismatch: %',v; end if;
  if has_function_privilege('authenticated',
    'public.analytics_report(text,text,text,text,text,uuid,uuid,uuid,text,integer,integer,text)',
    'execute') then raise exception 'analytics exposed to authenticated'; end if;
end $$;

begin;
set local session_replication_role = replica;
insert into auth.users(id,email) values ('10000000-0000-4000-8000-000000000001','analytics@example.invalid');
insert into public.staff_profiles(user_id,display_name,role) values
 ('10000000-0000-4000-8000-000000000001','Analytics','admin');
insert into public.customers(id,phone_e164,display_name,is_test) values
 ('20000000-0000-4000-8000-000000000001','+15550000801','A',true),
 ('20000000-0000-4000-8000-000000000002','+15550000802','B',true),
 ('20000000-0000-4000-8000-000000000003','+15550000803','C',false);
insert into public.conversations(id,customer_id,business_phone_number_id) values
 ('30000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','phone'),
 ('30000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000002','phone'),
 ('30000000-0000-4000-8000-000000000003','20000000-0000-4000-8000-000000000003','phone');
insert into public.whatsapp_templates(id,business_account_id,provider_template_id,name,
 language_code,category,approval_status,components,synced_at) values
 ('40000000-0000-4000-8000-000000000001','business','provider','analytics',
 'en','marketing','approved','[]',now());
insert into public.campaigns(id,name,template_id,created_by,created_at) values
 ('50000000-0000-4000-8000-000000000001','First','40000000-0000-4000-8000-000000000001',
  '10000000-0000-4000-8000-000000000001',now()-interval '3 hours'),
 ('50000000-0000-4000-8000-000000000002','Second','40000000-0000-4000-8000-000000000001',
  '10000000-0000-4000-8000-000000000001',now()-interval '3 hours');
insert into public.campaign_recipients(id,campaign_id,customer_id,status,created_at) values
 ('60000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','submitted',now()-interval '2 hours'),
 ('60000000-0000-4000-8000-000000000002','50000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000002','failed',now()-interval '2 hours'),
 ('60000000-0000-4000-8000-000000000003','50000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000001','submitted',now()-interval '2 hours'),
 ('60000000-0000-4000-8000-000000000004','50000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000003','submitted',now()-interval '2 hours');
insert into public.messages(id,conversation_id,customer_id,campaign_recipient_id,template_id,
 direction,sender_type,message_type,status,send_key,send_mode,sender_origin,submission_outcome,
 provider_message_id,provider_accepted_at,delivered_at,read_at,created_at) values
 ('70000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','60000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001',
 'outbound','system','template','read','a1','mock','campaign','accepted','provider-a1',now()-interval '90 minutes',now()-interval '80 minutes',now()-interval '70 minutes',now()-interval '2 hours'),
 ('70000000-0000-4000-8000-000000000002','30000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000002','60000000-0000-4000-8000-000000000002','40000000-0000-4000-8000-000000000001',
 'outbound','system','template','failed','a2','mock','campaign','rejected',null,null,null,null,now()-interval '2 hours'),
 ('70000000-0000-4000-8000-000000000003','30000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','60000000-0000-4000-8000-000000000003','40000000-0000-4000-8000-000000000001',
 'outbound','system','template','queued','a3','mock','campaign','uncertain',null,null,null,null,now()-interval '2 hours'),
 ('70000000-0000-4000-8000-000000000004','30000000-0000-4000-8000-000000000003','20000000-0000-4000-8000-000000000003','60000000-0000-4000-8000-000000000004','40000000-0000-4000-8000-000000000001',
 'outbound','system','template','sent','a4','live','campaign','accepted','provider-a4',now()-interval '90 minutes',null,null,now()-interval '2 hours');
update public.messages set outcome_recorded_at=now()-interval '1 hour'
 where submission_outcome in ('rejected','uncertain');
insert into public.messages(id,conversation_id,customer_id,direction,sender_type,message_type,status,
 provider_message_id,provider_occurred_at,body,reply_to_message_id,inferred_campaign_recipient_id,
 attribution_method,attribution_evidence,created_at) values
 ('80000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001',
 'inbound','customer','text','received','in1',now()-interval '60 minutes','hello','70000000-0000-4000-8000-000000000001','60000000-0000-4000-8000-000000000001','explicit_reply','{}',now()-interval '60 minutes'),
 ('80000000-0000-4000-8000-000000000002','30000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001',
 'inbound','customer','text','received','in2',now()-interval '50 minutes','buy',null,'60000000-0000-4000-8000-000000000001','recent_submitted','{}',now()-interval '50 minutes'),
 ('80000000-0000-4000-8000-000000000003','30000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000002',
 'inbound','customer','text','received','in3',now()-interval '40 minutes','question',null,null,null,null,now()-interval '40 minutes');
insert into public.engagement_decisions(id,conversation_id,customer_id,source_message_id,
 action,reason_codes,status,created_at) values
 ('90000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001',
 '80000000-0000-4000-8000-000000000002','reply','{greeting}','planned',now()-interval '45 minutes'),
 ('90000000-0000-4000-8000-000000000002','30000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000002',
 '80000000-0000-4000-8000-000000000003','handoff','{human}','handed_off',now()-interval '35 minutes');
insert into public.messages(id,conversation_id,customer_id,direction,sender_type,message_type,status,
 send_key,send_mode,sender_origin,submission_outcome,engagement_decision_id,provider_message_id,
 provider_accepted_at,created_at) values
 ('70000000-0000-4000-8000-000000000005','30000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001',
 'outbound','ai','text','sent','auto1','mock','autonomous_engagement','accepted','90000000-0000-4000-8000-000000000001','provider-auto1',now()-interval '30 minutes',now()-interval '40 minutes');
insert into public.leads(id,customer_id,campaign_recipient_id,source_message_id,engagement_decision_id,
 status,converted_at,created_at) values
 ('a0000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','60000000-0000-4000-8000-000000000001','80000000-0000-4000-8000-000000000002','90000000-0000-4000-8000-000000000001','converted',now()-interval '20 minutes',now()-interval '45 minutes');
insert into public.lead_activities(lead_id,actor_id,activity_type,details,occurred_at) values
 ('a0000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','status_change','{"from":"qualified","to":"converted"}',now()-interval '20 minutes');
insert into public.follow_ups(id,customer_id,status,reason,due_at,finished_at,created_at) values
 ('b0000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','completed','check',now()-interval '1 hour',now()-interval '10 minutes',now()-interval '2 hours'),
 ('b0000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000002','scheduled','check',now()-interval '1 hour',null,now()-interval '2 hours');
set local session_replication_role = origin;
do $$ declare v jsonb; c jsonb; begin
  v:=public.analytics_report('overview',(now()-interval '1 day')::text,(now()+interval '1 day')::text);
  if v#>>'{outreach,uniqueTargetedCustomers}'<>'2' or v#>>'{outreach,recipientRecords}'<>'3'
    or v#>>'{outreach,reservedMessages}'<>'4' or v#>>'{outreach,acceptedMessages}'<>'2'
    or v#>>'{outreach,deliveredMessages}'<>'1' or v#>>'{outreach,readMessages}'<>'1'
    or v#>>'{outreach,failedMessages}'<>'1' or v#>>'{outreach,uncertainMessages}'<>'1'
    or v#>>'{engagement,inboundMessages}'<>'3' or v#>>'{engagement,uniqueRespondingCustomers}'<>'2'
    or v#>>'{engagement,campaignAttributedRespondingCustomers}'<>'1'
    or v#>>'{engagement,explicitResponses}'<>'1' or v#>>'{engagement,inferredResponses}'<>'1'
    or v#>>'{engagement,campaignResponseRate}'<>'50.00'
    or v#>>'{crm,cohortConversionRate}'<>'100.00' or v#>>'{crm,convertedTransitions}'<>'1'
    or v#>>'{automation,acceptedAutonomousReplies}'<>'1'
    or v#>>'{automation,autonomousLatencySampleCount}'<>'1'
    or v#>>'{automation,handlingRate}'<>'66.67'
    or v#>>'{followUps,overdueCurrent}'<>'1'
    or v#>>'{followUps,createdCohortCompletionRate}'<>'50.00' then
    raise exception 'analytics business fixture mismatch: %',v; end if;
  c:=public.analytics_report('campaigns',(now()-interval '1 day')::text,(now()+interval '1 day')::text);
  if c->>'total'<>'2' or c#>>'{items,1,responding_customers}'<>'1' then
    raise exception 'campaign fixture mismatch: %',c; end if;
  v:=public.analytics_report('overview',(now()-interval '1 day')::text,(now()+interval '1 day')::text,
    'Asia/Kolkata','live');
  if v#>>'{outreach,acceptedMessages}'<>'1' or v#>>'{engagement,inboundMessages}'<>'0' then
    raise exception 'live scope isolation mismatch: %',v; end if;
  v:=public.analytics_report('trends',(now()-interval '1 day')::text,(now()+interval '1 day')::text);
  if (select sum((bucket->>'acceptedCampaignMessages')::integer) from jsonb_array_elements(v->'buckets') bucket)<>1
    or (select sum((bucket->>'inboundMessages')::integer) from jsonb_array_elements(v->'buckets') bucket)<>3 then
    raise exception 'trend total mismatch: %',v; end if;
end $$;
rollback;
