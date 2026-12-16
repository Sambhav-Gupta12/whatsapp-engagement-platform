begin;
insert into auth.users(id,email) values
 ('10000000-0000-4000-8000-000000000001','snapshot@example.invalid');
insert into public.staff_profiles(user_id,display_name,role) values
 ('10000000-0000-4000-8000-000000000001','Snapshot Staff','admin');
insert into public.customers(id,phone_e164,display_name,is_test) values
 ('20000000-0000-4000-8000-000000000001','+15550000701','आशा',true),
 ('20000000-0000-4000-8000-000000000002','+15550000702','Other',true);
insert into public.communication_consent_events(customer_id,decision,source,evidence_reference,occurred_at)
 select id,'granted','test','snapshot-'||id::text,now()-interval '1 day'
 from public.customers;
insert into public.conversations(id,customer_id,business_phone_number_id) values
 ('30000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','phone-1'),
 ('30000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000002','phone-1');
insert into public.messages(conversation_id,customer_id,direction,sender_type,
 message_type,status,provider_message_id,provider_occurred_at,body)
 values('30000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001',
 'inbound','customer','text','received','initial-1',now()-interval '1 hour','hello');
insert into public.whatsapp_templates(id,business_account_id,provider_template_id,name,
 language_code,category,approval_status,components,synced_at) values
 ('40000000-0000-4000-8000-000000000001','business-1','provider-template-1',
 'greeting','hi','utility','approved',
 '[{"type":"BODY","text":"नमस्ते {{1}}! {{1}}"},{"type":"FOOTER","text":"धन्यवाद"}]',now());
update public.communication_policy_settings set default_contact_start='00:00',
 default_contact_end='23:59:59.999999',operational_daily_cap=1000;
do $$ declare v_text jsonb; v_template jsonb; v_again jsonb; v_reply jsonb; v_id uuid;
  v_render jsonb;
begin
  v_render:=public.render_whatsapp_template(
    '[{"type":"BODY","text":"नमस्ते {{1}}! {{1}}"},{"type":"FOOTER","text":"धन्यवाद"}]',
    '[{"type":"body","parameters":[{"type":"text","text":"आशा"}]}]');
  if v_render->>'status'<>'complete' or v_render#>>'{content,0,text}'<>'नमस्ते आशा! आशा'
    then raise exception 'unicode or repeated placeholder render'; end if;
  v_render:=public.render_whatsapp_template(
    '[{"type":"HEADER","format":"IMAGE"},{"type":"BODY","text":"{{name}}"}]',
    '[{"type":"body","parameters":[{"type":"text","parameter_name":"name","text":"A"}]}]');
  if v_render->>'status'<>'partial' or v_render#>>'{content,1,text}'<>'A'
    then raise exception 'partial or named render'; end if;
  v_render:=public.render_whatsapp_template(
    '[{"type":"BUTTONS","buttons":[{"type":"QUICK_REPLY","text":"हाँ"}]}]','[]');
  if v_render->>'status'<>'complete' or v_render#>>'{content,0,buttons,0}'<>'हाँ'
    then raise exception 'static button render'; end if;
  v_text:=public.reserve_whatsapp_message_with_snapshot(
    '20000000-0000-4000-8000-000000000001','phone-1',null,'Exact text',
    'snapshot-text-1','10000000-0000-4000-8000-000000000001','mock','fp-text',
    null,'[]');
  v_id:=(v_text->>'id')::uuid;
  if v_text->>'created'<>'true' or not exists(
    select 1 from public.message_snapshots s join public.messages m on m.id=s.message_id
    where s.message_id=v_id and s.rendered_content->>'text'='Exact text'
      and m.sender_origin='direct_staff' and m.provider_accepted_at is null)
    then raise exception 'direct text reservation snapshot'; end if;
  v_again:=public.reserve_whatsapp_message_with_snapshot(
    '20000000-0000-4000-8000-000000000001','phone-1',null,'Exact text',
    'snapshot-text-1','10000000-0000-4000-8000-000000000001','mock','fp-text',
    null,'[]');
  if v_again->>'created'<>'false' or (v_again->>'id')::uuid<>v_id
    or (select count(*) from public.message_snapshots where message_id=v_id)<>1
    then raise exception 'duplicate reservation'; end if;
  begin
    update public.message_snapshots set rendering_status='partial' where message_id=v_id;
    raise exception 'mutable snapshot accepted';
  exception when sqlstate 'P0001' then null; end;
  begin
    perform public.capture_message_snapshot('00000000-0000-4000-8000-000000000001',
      '[]','direct_staff');
    raise exception 'orphan snapshot accepted';
  exception when sqlstate 'P0002' then null; end;
  v_template:=public.reserve_whatsapp_message_with_snapshot(
    '20000000-0000-4000-8000-000000000001','phone-1',
    '40000000-0000-4000-8000-000000000001',null,'snapshot-template-1',
    '10000000-0000-4000-8000-000000000001','mock','fp-template',
    'business-1',
    '[{"type":"body","parameters":[{"type":"text","text":"आशा"}]}]');
  if v_template->>'created'<>'true' or not exists(
    select 1 from public.message_snapshots where message_id=(v_template->>'id')::uuid
      and template_name='greeting' and template_language='hi'
      and rendered_content#>>'{0,text}'='नमस्ते आशा! आशा')
    then raise exception 'direct template snapshot'; end if;
  update public.whatsapp_templates set components='[{"type":"BODY","text":"changed"}]'
    where id='40000000-0000-4000-8000-000000000001';
  if (select rendered_content#>>'{0,text}' from public.message_snapshots
      where message_id=(v_template->>'id')::uuid)<>'नमस्ते आशा! आशा'
    then raise exception 'snapshot changed after template update'; end if;
  perform public.complete_whatsapp_send((v_template->>'id')::uuid,'provider-direct-1',null);
  if not exists(select 1 from public.messages
    where id=(v_template->>'id')::uuid and provider_accepted_at is not null)
    then raise exception 'acceptance timestamp missing'; end if;
  v_reply:=public.reserve_conversation_reply_with_snapshot(
    '30000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000001','Staff reply','snapshot-reply-1',
    'mock','fp-reply','phone-1');
  if v_reply->>'created'<>'true' or not exists(
    select 1 from public.messages m join public.message_snapshots s on s.message_id=m.id
    where m.id=(v_reply->>'id')::uuid and m.sender_origin='manual_reply'
      and m.staff_user_id='10000000-0000-4000-8000-000000000001'
      and s.rendered_content->>'text'='Staff reply')
    then raise exception 'manual reply snapshot'; end if;
end $$;
update public.whatsapp_templates set category='marketing'
 where id='40000000-0000-4000-8000-000000000001';
update public.communication_policy_settings set proactive_cooldown_hours=0,
 proactive_customer_daily_cap=10;
insert into public.campaigns(id,name,template_id,created_by) values
 ('50000000-0000-4000-8000-000000000001','Campaign',
 '40000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001');
insert into public.campaign_recipients(id,campaign_id,customer_id) values
 ('60000000-0000-4000-8000-000000000001',
 '50000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001');
insert into public.messages(id,conversation_id,customer_id,campaign_recipient_id,template_id,
 direction,sender_type,message_type,status,send_key,provider_message_id,provider_accepted_at)
 values('70000000-0000-4000-8000-000000000001',
 '30000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001',
 '60000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001',
 'outbound','system','template','sent','campaign:test','provider-campaign-1',now()-interval '5 minutes');
insert into public.webhook_events(dedupe_key,event_type,payload) values
 ('in:reply-campaign-1','inbound',
 '{"reply_to_provider_message_id":"provider-campaign-1"}');
insert into public.messages(id,conversation_id,customer_id,direction,sender_type,
 message_type,status,provider_message_id,provider_occurred_at,body) values
 ('80000000-0000-4000-8000-000000000001',
 '30000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001',
 'inbound','customer','text','received','reply-campaign-1',now(),'interested'),
 ('80000000-0000-4000-8000-000000000002',
 '30000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000002',
 'inbound','customer','text','received','other-inbound',now(),'hello');
do $$ begin
 if not exists(select 1 from public.messages where id='80000000-0000-4000-8000-000000000001'
   and reply_to_message_id='70000000-0000-4000-8000-000000000001'
   and attribution_method='explicit_reply'
   and inferred_campaign_recipient_id='60000000-0000-4000-8000-000000000001')
   then raise exception 'explicit reply attribution'; end if;
 if exists(select 1 from public.messages where id='80000000-0000-4000-8000-000000000002'
   and attribution_method is not null)
   then raise exception 'unattributed customer inferred'; end if;
 begin
  update public.messages set reply_to_message_id='70000000-0000-4000-8000-000000000001'
    where id='80000000-0000-4000-8000-000000000002';
  raise exception 'cross-customer reply accepted';
 exception when foreign_key_violation then null; end;
end $$;
insert into public.campaigns(id,name,template_id,created_by) values
 ('50000000-0000-4000-8000-000000000002','Campaign two',
 '40000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001');
insert into public.campaign_recipients(id,campaign_id,customer_id) values
 ('60000000-0000-4000-8000-000000000002',
 '50000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000001'),
 ('60000000-0000-4000-8000-000000000003',
 '50000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000002');
insert into public.messages(id,conversation_id,customer_id,campaign_recipient_id,template_id,
 direction,sender_type,message_type,status,send_key,provider_message_id,provider_accepted_at)
 values
 ('70000000-0000-4000-8000-000000000002',
 '30000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001',
 '60000000-0000-4000-8000-000000000002','40000000-0000-4000-8000-000000000001',
 'outbound','system','template','sent','campaign:test2','provider-campaign-2',now()-interval '2 minutes'),
 ('70000000-0000-4000-8000-000000000003',
 '30000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000002',
 '60000000-0000-4000-8000-000000000003','40000000-0000-4000-8000-000000000001',
 'outbound','system','template','sent','campaign:test3','provider-campaign-3',now()-interval '4 days');
insert into public.messages(id,conversation_id,customer_id,direction,sender_type,
 message_type,status,provider_message_id,provider_occurred_at,body) values
 ('80000000-0000-4000-8000-000000000003',
 '30000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001',
 'inbound','customer','text','received','inferred-1',now(),'new reply'),
 ('80000000-0000-4000-8000-000000000004',
 '30000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001',
 'inbound','customer','text','received','inferred-2',now(),'same conversation'),
 ('80000000-0000-4000-8000-000000000005',
 '30000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000002',
 'inbound','customer','text','received','expired-1',now(),'too late');
insert into public.webhook_events(dedupe_key,event_type,payload) values
 ('in:unresolved-1','inbound','{"reply_to_provider_message_id":"late-provider"}');
insert into public.messages(id,conversation_id,customer_id,direction,sender_type,
 message_type,status,provider_message_id,provider_occurred_at,body) values
 ('80000000-0000-4000-8000-000000000006',
 '30000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001',
 'inbound','customer','text','received','unresolved-1',now(),'late reference');
do $$ begin
 if not exists(select 1 from public.messages where id='80000000-0000-4000-8000-000000000003'
   and attribution_method='recent_submitted'
   and inferred_campaign_recipient_id='60000000-0000-4000-8000-000000000002')
   then raise exception 'inference missing'; end if;
 if exists(select 1 from public.messages where id in
   ('80000000-0000-4000-8000-000000000004','80000000-0000-4000-8000-000000000005')
   and attribution_method is not null)
   then raise exception 'repeat or expired inference'; end if;
 if not exists(select 1 from public.messages where id='80000000-0000-4000-8000-000000000006'
   and reply_reference_provider_id='late-provider' and reply_to_message_id is null
   and attribution_method is null)
   then raise exception 'unresolved reference evidence'; end if;
end $$;
insert into public.messages(id,conversation_id,customer_id,staff_user_id,direction,sender_type,
 message_type,status,send_key,body) values
 ('70000000-0000-4000-8000-000000000004',
 '30000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001',
 '10000000-0000-4000-8000-000000000001','outbound','agent','text','queued','late-outbound','late response');
update public.messages set provider_message_id='late-provider',
 provider_accepted_at=now(),status='sent'
 where id='70000000-0000-4000-8000-000000000004';
do $$ begin
 if not exists(select 1 from public.messages where id='80000000-0000-4000-8000-000000000006'
   and reply_to_message_id='70000000-0000-4000-8000-000000000004')
   then raise exception 'delayed reference unresolved'; end if;
end $$;
insert into public.customers(id,phone_e164,display_name,is_test) values
 ('20000000-0000-4000-8000-000000000003','+15550000703','Recipient Three',true),
 ('20000000-0000-4000-8000-000000000004','+15550000704','Follow-up Four',true),
 ('20000000-0000-4000-8000-000000000005','+15550000705','Recipient Five',true);
insert into public.communication_consent_events(customer_id,decision,source,evidence_reference,occurred_at)
 select id,'granted','test','snapshot-'||id::text,now()-interval '1 day'
 from public.customers where id in
 ('20000000-0000-4000-8000-000000000003','20000000-0000-4000-8000-000000000004',
  '20000000-0000-4000-8000-000000000005');
insert into public.whatsapp_templates(id,business_account_id,provider_template_id,name,
 language_code,category,approval_status,components,synced_at) values
 ('40000000-0000-4000-8000-000000000003','business-1','provider-template-3',
 'personal','en','marketing','approved','[{"type":"BODY","text":"Hi {{1}}"}]',now());
insert into public.campaigns(id,name,template_id,created_by,status,scheduled_at,
 phone_number_id,business_account_id,send_mode) values
 ('50000000-0000-4000-8000-000000000003','Dispatch Campaign',
 '40000000-0000-4000-8000-000000000003',
 '10000000-0000-4000-8000-000000000001','scheduled',now()-interval '1 minute',
 'phone-1','business-1','mock');
insert into public.campaign_recipients(id,campaign_id,customer_id,template_parameters) values
 ('60000000-0000-4000-8000-000000000004',
 '50000000-0000-4000-8000-000000000003','20000000-0000-4000-8000-000000000003',
 '{"1":"display_name"}'),
 ('60000000-0000-4000-8000-000000000005',
 '50000000-0000-4000-8000-000000000003','20000000-0000-4000-8000-000000000005',
 '{"1":"display_name"}');
insert into public.jobs(id,type,idempotency_key,payload,status,attempts,
 lease_token,lease_expires_at) values
 ('90000000-0000-4000-8000-000000000001','campaign_send','campaign:test4',
 '{"recipient_id":"60000000-0000-4000-8000-000000000004"}',
 'running',1,'91000000-0000-4000-8000-000000000001',now()+interval '1 minute');
do $$ declare v_result jsonb; begin
 v_result:=public.prepare_campaign_send_with_snapshot(
  '90000000-0000-4000-8000-000000000001',
  '91000000-0000-4000-8000-000000000001',1000,0);
 if v_result->>'action'<>'send' or not exists(
   select 1 from public.messages m join public.message_snapshots s on s.message_id=m.id
   where m.id=(v_result->>'message_id')::uuid and m.sender_origin='campaign'
     and m.campaign_recipient_id='60000000-0000-4000-8000-000000000004'
     and s.template_name='personal'
     and s.rendered_content#>>'{0,text}'='Hi Recipient Three')
   then raise exception 'campaign snapshot wrapper'; end if;
end $$;
insert into public.jobs(id,type,idempotency_key,payload,status,attempts,
 lease_token,lease_expires_at) values
 ('90000000-0000-4000-8000-000000000003','campaign_send','campaign:test5',
 '{"recipient_id":"60000000-0000-4000-8000-000000000005"}',
 'running',1,'91000000-0000-4000-8000-000000000003',now()+interval '1 minute');
do $$ declare v_result jsonb; begin
 v_result:=public.prepare_campaign_send_with_snapshot(
  '90000000-0000-4000-8000-000000000003',
  '91000000-0000-4000-8000-000000000003',1000,0);
 if v_result->>'action'<>'send' or not exists(
   select 1 from public.message_snapshots
   where message_id=(v_result->>'message_id')::uuid
     and rendered_content#>>'{0,text}'='Hi Recipient Five'
     and resolved_components#>>'{0,parameters,0,text}'='Recipient Five')
   then raise exception 'recipient-specific snapshot'; end if;
end $$;
insert into public.conversations(id,customer_id,business_phone_number_id) values
 ('30000000-0000-4000-8000-000000000004','20000000-0000-4000-8000-000000000004','phone-1');
insert into public.messages(id,conversation_id,customer_id,direction,sender_type,
 message_type,status,provider_message_id,provider_occurred_at,body) values
 ('80000000-0000-4000-8000-000000000007',
 '30000000-0000-4000-8000-000000000004','20000000-0000-4000-8000-000000000004',
 'inbound','customer','text','received','follow-up-source',now()-interval '2 hours','Please remind me');
insert into public.whatsapp_templates(id,business_account_id,provider_template_id,name,
 language_code,category,approval_status,components,synced_at) values
 ('40000000-0000-4000-8000-000000000002','business-1','provider-template-2',
 'reminder','en','utility','approved','[{"type":"BODY","text":"Reminder: {{1}}"}]',now());
insert into public.follow_ups(id,customer_id,reason,due_at,engagement_source_message_id,
 engagement_template_id,engagement_phone_number_id,engagement_context) values
 ('a0000000-0000-4000-8000-000000000001',
 '20000000-0000-4000-8000-000000000004','Reminder',now(),
 '80000000-0000-4000-8000-000000000007',
 '40000000-0000-4000-8000-000000000002','phone-1','tomorrow');
insert into public.jobs(id,type,idempotency_key,payload,follow_up_id,status,attempts,
 lease_token,lease_expires_at) values
 ('90000000-0000-4000-8000-000000000002','engagement_follow_up','followup:test',
 '{"mode":"mock","business_account_id":"business-1"}',
 'a0000000-0000-4000-8000-000000000001','running',1,
 '91000000-0000-4000-8000-000000000002',now()+interval '1 minute');
do $$ declare v_result jsonb; begin
 v_result:=public.prepare_engagement_follow_up_with_snapshot(
  '90000000-0000-4000-8000-000000000002',
  '91000000-0000-4000-8000-000000000002',1000,0,10);
 if v_result->>'action'<>'send' or not exists(
   select 1 from public.messages m join public.message_snapshots s on s.message_id=m.id
   where m.id=(v_result->>'message_id')::uuid
     and m.sender_origin='automated_follow_up'
     and m.follow_up_id='a0000000-0000-4000-8000-000000000001'
     and s.rendered_content#>>'{0,text}'='Reminder: tomorrow')
   then raise exception 'follow-up snapshot wrapper: %',v_result; end if;
end $$;
insert into public.leads(id,customer_id,campaign_recipient_id) values
 ('b0000000-0000-4000-8000-000000000001',
 '20000000-0000-4000-8000-000000000001',
 '60000000-0000-4000-8000-000000000001');
do $$ begin
 perform public.attribute_existing_lead(
  'b0000000-0000-4000-8000-000000000001',
  '80000000-0000-4000-8000-000000000001',null,
  '60000000-0000-4000-8000-000000000001','explicit_reply');
 if not exists(select 1 from public.leads
   where id='b0000000-0000-4000-8000-000000000001'
   and source_message_id='80000000-0000-4000-8000-000000000001'
   and campaign_recipient_id='60000000-0000-4000-8000-000000000001')
   then raise exception 'lead attribution missing'; end if;
 begin
  perform public.attribute_existing_lead(
   'b0000000-0000-4000-8000-000000000001',
   '80000000-0000-4000-8000-000000000003',null,
   '60000000-0000-4000-8000-000000000002','recent_submitted');
  raise exception 'lead acquisition attribution overwritten';
 exception when sqlstate 'P0001' then null; end;
 begin
  update public.leads set source_message_id='80000000-0000-4000-8000-000000000002'
    where id='b0000000-0000-4000-8000-000000000001';
  raise exception 'cross customer lead source accepted';
 exception when sqlstate 'P0001' then null; end;
end $$;
rollback;
