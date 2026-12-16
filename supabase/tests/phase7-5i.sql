begin;
insert into auth.users(id,email) values ('10000000-0000-4000-8000-000000000081','recurring@example.invalid');
insert into public.staff_profiles(user_id,display_name,role) values
 ('10000000-0000-4000-8000-000000000081','Recurring Admin','admin');
insert into public.segments(id,name) values ('20000000-0000-4000-8000-000000000081','Recurring segment');
insert into public.whatsapp_templates(id,business_account_id,provider_template_id,name,
 language_code,category,approval_status,components,synced_at) values
 ('30000000-0000-4000-8000-000000000081','business-1','provider-1',
 'product_offer','en','marketing','approved',
 '[{"type":"BODY","text":"Hello {{1}}, explore {{2}}"}]',now());
insert into public.customers(id,phone_e164,display_name,is_test) values
 ('40000000-0000-4000-8000-000000000081','+15550000881','One',true),
 ('40000000-0000-4000-8000-000000000082','+15550000882','Two',true),
 ('40000000-0000-4000-8000-000000000083','+15550000883','Three',true);
insert into public.segment_customers(segment_id,customer_id)
 select '20000000-0000-4000-8000-000000000081',id from public.customers;
insert into public.communication_consent_events(customer_id,decision,source,evidence_reference,occurred_at)
 select id,case when id='40000000-0000-4000-8000-000000000083' then 'revoked' else 'granted' end,
 'test','recurring-'||id::text,now()-interval '1 day' from public.customers;
insert into public.customer_preferences(customer_id,interests) values
 ('40000000-0000-4000-8000-000000000081',array['chairs']),
 ('40000000-0000-4000-8000-000000000082',array['chairs']);
insert into public.conversations(id,customer_id,business_phone_number_id) values
 ('50000000-0000-4000-8000-000000000081','40000000-0000-4000-8000-000000000081','phone-1'),
 ('50000000-0000-4000-8000-000000000082','40000000-0000-4000-8000-000000000082','phone-1');
insert into public.messages(id,conversation_id,customer_id,direction,sender_type,
 message_type,status,provider_message_id,provider_occurred_at,body) values
 ('60000000-0000-4000-8000-000000000081','50000000-0000-4000-8000-000000000081',
 '40000000-0000-4000-8000-000000000081','inbound','customer','text','received',
 'recurring-in-1',now()-interval '1 hour','I like chairs'),
 ('60000000-0000-4000-8000-000000000082','50000000-0000-4000-8000-000000000082',
 '40000000-0000-4000-8000-000000000082','inbound','customer','text','received',
 'recurring-in-2',now()-interval '1 hour','I like chairs');
insert into public.customer_memories(customer_id,source_message_id,kind,memory_key,value,
 status,observed_at,subject,polarity) values
 ('40000000-0000-4000-8000-000000000081','60000000-0000-4000-8000-000000000081',
 'interest','recurring-interest-1','"chairs"','active',now()-interval '1 hour','chairs','positive'),
 ('40000000-0000-4000-8000-000000000082','60000000-0000-4000-8000-000000000082',
 'interest','recurring-interest-2','"chairs"','active',now()-interval '1 hour','chairs','positive');
update public.communication_policy_settings set default_contact_start='00:00',
 default_contact_end='23:59:59.999999',proactive_cooldown_hours=0,
 proactive_customer_daily_cap=10,operational_daily_cap=1000,proactive_daily_cap=1000;
do $$ declare v_config jsonb; v_run jsonb; v_job jsonb; v_send jsonb; v_campaign uuid;
 v_missed jsonb; v_first uuid; v_snapshot uuid; v_fair jsonb;
 v_manual uuid; v_missing_job uuid;
begin
 if app_private.next_recurring_run('Asia/Kolkata','09:00',null,
   '2026-12-16T03:29:00Z')<>'2026-12-16T03:30:00Z'::timestamptz then
   raise exception 'timezone calculation incorrect'; end if;
 v_config:=public.save_recurring_campaign(null,'Daily chairs',
  '20000000-0000-4000-8000-000000000081','30000000-0000-4000-8000-000000000081',
  '{"1":"display_name","2":"current_interest"}','chairs','09:00','Asia/Kolkata',2,
  null,null,'10000000-0000-4000-8000-000000000081',null);
 update public.recurring_campaigns set next_run_at=now()-interval '1 minute'
  where id=(v_config->>'id')::uuid;
 v_run:=public.generate_due_recurring_campaign('mock','phone-1','business-1');
 v_campaign:=(v_run->>'campaignId')::uuid;
 if v_run->>'action'<>'generated' or (v_run->>'recipientCount')::integer<>2
   or (select count(*) from public.campaign_recipients where campaign_id=v_campaign)<>2
   or exists(select 1 from public.campaign_recipients where campaign_id=v_campaign
     and customer_id='40000000-0000-4000-8000-000000000083') then
   raise exception 'recurring selection failed: %',v_run; end if;
 if public.generate_due_recurring_campaign('mock','phone-1','business-1') is not null then
   raise exception 'duplicate occurrence generated'; end if;
 v_job:=public.claim_campaign_job(60);
 v_send:=public.prepare_campaign_send_with_snapshot((v_job->>'job_id')::uuid,
   (v_job->>'lease_token')::uuid,1000,0);
 if v_send->>'action'<>'send' or v_send#>>'{components,0,parameters,1,text}'<>'chairs'
   or not exists(select 1 from public.message_snapshots where message_id=(v_send->>'message_id')::uuid
     and resolved_components#>>'{0,parameters,1,text}'='chairs') then
   raise exception 'personalization snapshot failed: %',v_send; end if;
 v_snapshot:=(v_send->>'message_id')::uuid;
 select customer_id into v_first from public.messages where id=v_snapshot;
 update public.customer_memories set polarity='negative' where kind='interest'
   and customer_id<>v_first and customer_id in (select customer_id
     from public.campaign_recipients where campaign_id=v_campaign);
 v_job:=public.claim_campaign_job(60);
 v_send:=public.prepare_campaign_send_with_snapshot((v_job->>'job_id')::uuid,
   (v_job->>'lease_token')::uuid,1000,0);
 if v_send->>'action'<>'skipped' or v_send->>'reason'<>'NEGATIVE_INTEREST' then
   raise exception 'late negative interest not enforced: %',v_send; end if;
 update public.customer_memories set value='"tables"',subject='tables'
   where customer_id=v_first and kind='interest';
 if not exists(select 1 from public.message_snapshots where message_id=v_snapshot
   and resolved_components#>>'{0,parameters,1,text}'='chairs') then
   raise exception 'snapshot changed with memory'; end if;
 update public.customer_memories set polarity='positive' where kind='interest'
   and customer_id<>v_first and customer_id in (select customer_id
     from public.campaign_recipients where campaign_id=v_campaign);
 v_fair:=public.save_recurring_campaign(null,'Fair chairs',
  '20000000-0000-4000-8000-000000000081','30000000-0000-4000-8000-000000000081',
  '{"1":"display_name","2":"current_interest"}','chairs','09:00','Asia/Kolkata',1,
  null,null,'10000000-0000-4000-8000-000000000081',null);
 update public.recurring_campaigns set next_run_at=now()-interval '1 minute'
   where id=(v_fair->>'id')::uuid;
 v_run:=public.generate_due_recurring_campaign('mock','phone-1','business-1');
 if (v_run->>'recipientCount')::integer<>1 or exists(select 1 from public.campaign_recipients
   where campaign_id=(v_run->>'campaignId')::uuid and customer_id=v_first) then
   raise exception 'least-recently-contacted selection failed: %',v_run; end if;
 perform public.change_recurring_campaign_status((v_fair->>'id')::uuid,'disable',
   '10000000-0000-4000-8000-000000000081',1);
 perform public.change_recurring_campaign_status((v_config->>'id')::uuid,'pause',
   '10000000-0000-4000-8000-000000000081',1);
 update public.recurring_campaigns set next_run_at=now()-interval '1 minute'
  where id=(v_config->>'id')::uuid;
 if public.generate_due_recurring_campaign('mock','phone-1','business-1') is not null then
   raise exception 'paused recurrence ran'; end if;
 perform public.change_recurring_campaign_status((v_config->>'id')::uuid,'resume',
   '10000000-0000-4000-8000-000000000081',2);
 if (select next_run_at from public.recurring_campaigns where id=(v_config->>'id')::uuid)<=now()
   then raise exception 'resume did not calculate future run'; end if;
 perform public.change_recurring_campaign_status((v_config->>'id')::uuid,'disable',
   '10000000-0000-4000-8000-000000000081',3);
 v_missed:=public.save_recurring_campaign(null,'Missed chairs',
  '20000000-0000-4000-8000-000000000081','30000000-0000-4000-8000-000000000081',
  '{"1":"display_name","2":"current_interest"}','chairs','09:00','Asia/Kolkata',2,
  null,null,'10000000-0000-4000-8000-000000000081',null);
 update public.recurring_campaigns set next_run_at=now()-interval '3 days'
  where id=(v_missed->>'id')::uuid;
 v_run:=public.generate_due_recurring_campaign('mock','phone-1','business-1');
 if v_run->>'action'<>'missed' or not exists(select 1 from public.recurring_run_events
   where recurring_campaign_id=(v_missed->>'id')::uuid and outcome='missed')
   or (select next_run_at from public.recurring_campaigns
     where id=(v_missed->>'id')::uuid)<=now() then
   raise exception 'missed-run catch-up was not bounded: %',v_run; end if;
 insert into public.communication_consent_events(customer_id,decision,source,evidence_reference,occurred_at)
   values('40000000-0000-4000-8000-000000000083','granted','test','personalization-test',now());
 insert into public.customer_preferences(customer_id,interests) values
   ('40000000-0000-4000-8000-000000000083',array['chairs']);
 v_manual:=public.save_campaign_with_relevance(null,'Missing memory',
   '20000000-0000-4000-8000-000000000081',
   '30000000-0000-4000-8000-000000000081',
   '{"1":"display_name","2":"current_interest"}',
   '10000000-0000-4000-8000-000000000081','chairs');
 perform public.schedule_campaign(v_manual,now()+interval '1 minute','phone-1','business-1','mock');
 select j.id into v_missing_job from public.jobs j join public.campaign_recipients r
   on r.id=(j.payload->>'recipient_id')::uuid where r.campaign_id=v_manual
   and r.customer_id='40000000-0000-4000-8000-000000000083';
 update public.jobs set status='running',attempts=1,
   lease_token='70000000-0000-4000-8000-000000000081',
   lease_expires_at=now()+interval '5 minutes' where id=v_missing_job;
 v_send:=public.prepare_campaign_send_with_snapshot(v_missing_job,
   '70000000-0000-4000-8000-000000000081',1000,0);
 if v_send->>'action'<>'skipped' or v_send->>'reason'<>'PERSONALIZATION_UNAVAILABLE' then
   raise exception 'missing structured parameter not suppressed: %',v_send; end if;
end $$;
rollback;
