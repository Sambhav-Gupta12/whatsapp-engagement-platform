begin;
insert into public.customers(id,phone_e164,display_name,is_test) values
 ('20000000-0000-4000-8000-0000000000d1','+15550000881','One',true),
 ('20000000-0000-4000-8000-0000000000d2','+15550000882','Two',true),
 ('20000000-0000-4000-8000-0000000000d3','+15550000883','Three',true);
insert into public.conversations(id,customer_id,business_phone_number_id) values
 ('30000000-0000-4000-8000-0000000000d1','20000000-0000-4000-8000-0000000000d1','phone-1'),
 ('30000000-0000-4000-8000-0000000000d2','20000000-0000-4000-8000-0000000000d2','phone-1'),
 ('30000000-0000-4000-8000-0000000000d3','20000000-0000-4000-8000-0000000000d3','phone-1');
insert into public.messages(id,conversation_id,customer_id,direction,sender_type,message_type,status,provider_message_id,provider_occurred_at,body) values
 ('40000000-0000-4000-8000-0000000000d1','30000000-0000-4000-8000-0000000000d1','20000000-0000-4000-8000-0000000000d1','inbound','customer','text','received','phase10d-in-1',now(),'Please follow up'),
 ('40000000-0000-4000-8000-0000000000d2','30000000-0000-4000-8000-0000000000d2','20000000-0000-4000-8000-0000000000d2','inbound','customer','text','received','phase10d-in-2',now(),'Please follow up'),
 ('40000000-0000-4000-8000-0000000000d3','30000000-0000-4000-8000-0000000000d3','20000000-0000-4000-8000-0000000000d3','inbound','customer','text','received','phase10d-in-3',now(),'Please follow up');
insert into public.leads(id,customer_id,status) values
 ('50000000-0000-4000-8000-0000000000d1','20000000-0000-4000-8000-0000000000d1','new');
insert into public.leads(id,customer_id,status,lost_at,lost_reason) values
 ('50000000-0000-4000-8000-0000000000d3','20000000-0000-4000-8000-0000000000d3','lost',now(),'Test closure');
insert into public.follow_ups(id,customer_id,reason,due_at,engagement_source_message_id) values
 ('60000000-0000-4000-8000-0000000000d1','20000000-0000-4000-8000-0000000000d1','ENGAGEMENT_FOLLOW_UP',now()+interval '1 hour','40000000-0000-4000-8000-0000000000d1'),
 ('60000000-0000-4000-8000-0000000000d2','20000000-0000-4000-8000-0000000000d2','ENGAGEMENT_FOLLOW_UP',now()+interval '1 hour','40000000-0000-4000-8000-0000000000d2'),
 ('60000000-0000-4000-8000-0000000000d3','20000000-0000-4000-8000-0000000000d3','ENGAGEMENT_FOLLOW_UP',now()+interval '1 hour','40000000-0000-4000-8000-0000000000d3');
do $$ begin
 if (select lead_id from public.follow_ups where id='60000000-0000-4000-8000-0000000000d1') is distinct from '50000000-0000-4000-8000-0000000000d1'::uuid then raise exception 'active lead not linked'; end if;
 if exists(select 1 from public.follow_ups where id in ('60000000-0000-4000-8000-0000000000d2','60000000-0000-4000-8000-0000000000d3') and lead_id is not null) then raise exception 'ineligible lead linked'; end if;
end $$;
insert into public.engagement_decisions(conversation_id,customer_id,source_message_id,action,reason_codes,status,requested_at,follow_up_id)
 values('30000000-0000-4000-8000-0000000000d2','20000000-0000-4000-8000-0000000000d2','40000000-0000-4000-8000-0000000000d2','follow_up',array['CUSTOMER_REQUESTED_TIME'],'scheduled',now()+interval '1 hour','60000000-0000-4000-8000-0000000000d2');
insert into public.leads(id,customer_id,status) values
 ('50000000-0000-4000-8000-0000000000d2','20000000-0000-4000-8000-0000000000d2','new');
insert into public.lead_activities(lead_id,activity_type,details)
 select '50000000-0000-4000-8000-0000000000d2','system_evidence',jsonb_build_object('engagement_decision_id',id,'source_message_id',source_message_id)
 from public.engagement_decisions where follow_up_id='60000000-0000-4000-8000-0000000000d2';
do $$ begin
 if (select lead_id from public.follow_ups where id='60000000-0000-4000-8000-0000000000d2') is distinct from '50000000-0000-4000-8000-0000000000d2'::uuid then raise exception 'decision lead not linked'; end if;
end $$;
rollback;
