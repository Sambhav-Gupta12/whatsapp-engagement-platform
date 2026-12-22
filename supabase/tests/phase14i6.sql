begin;
insert into auth.users(id,email) values('10000000-0000-4000-8000-000000001406','reliability@example.invalid');
insert into public.staff_profiles(user_id,display_name,role) values('10000000-0000-4000-8000-000000001406','Synthetic staff','admin');
insert into public.customers(id,phone_e164,display_name,is_test) values ('20000000-0000-4000-8000-000000001406','+15550001406','Synthetic reliability',true);
insert into public.conversations(id,customer_id,business_phone_number_id) values ('30000000-0000-4000-8000-000000001406','20000000-0000-4000-8000-000000001406','phone-test');
do $$ declare body text; m uuid; d uuid; l uuid; before_row jsonb; begin
foreach body in array array['I''ve decided to purchase the premium plan.','मैं प्रीमियम प्लान खरीदना चाहता हूँ।','Main premium plan kharidna chahta hoon.'] loop
 m:=gen_random_uuid(); d:=gen_random_uuid();
 insert into public.messages(id,conversation_id,customer_id,direction,sender_type,message_type,status,provider_message_id,provider_occurred_at,body) values(m,'30000000-0000-4000-8000-000000001406','20000000-0000-4000-8000-000000001406','inbound','customer','text','received',m::text,now(),body);
 insert into public.engagement_decisions(id,conversation_id,customer_id,source_message_id,action,reason_codes) values(d,'30000000-0000-4000-8000-000000001406','20000000-0000-4000-8000-000000001406',m,'reply',array['VERIFIED_ANSWER']);
 select to_jsonb(x) into before_row from public.leads x where customer_id='20000000-0000-4000-8000-000000001406';
 l:=app_private.record_engagement_lead(d);
 if before_row is not null and before_row is distinct from (select to_jsonb(x) from public.leads x where id=l) then raise exception 'evidence changed staff-managed lead'; end if;
 if l is null then raise exception 'missing evidence for %',body; end if;
 select to_jsonb(x) into before_row from public.leads x where id=l;
 perform app_private.record_engagement_lead(d);
 if before_row is distinct from (select to_jsonb(x) from public.leads x where id=l) then raise exception 'replay changed lead'; end if;
 update public.leads set status='qualified',purchase_intent='high',assigned_to='10000000-0000-4000-8000-000000001406',version=3 where id=l;
end loop;
if (select count(*) from public.leads where customer_id='20000000-0000-4000-8000-000000001406')<>1 or (select count(*) from public.lead_activities where lead_id=l)<>3 then raise exception 'duplicate lead or missing activity'; end if;
foreach body in array array['I am interested in your premium plan.','Can you tell me how to purchase it?','I might buy it.','मैं नहीं खरीदना चाहता हूँ।','He said "I want to buy it"'] loop
 m:=gen_random_uuid(); d:=gen_random_uuid();
 insert into public.messages(id,conversation_id,customer_id,direction,sender_type,message_type,status,provider_message_id,provider_occurred_at,body) values(m,'30000000-0000-4000-8000-000000001406','20000000-0000-4000-8000-000000001406','inbound','customer','text','received',m::text,now(),body);
 insert into public.engagement_decisions(id,conversation_id,customer_id,source_message_id,action,reason_codes) values(d,'30000000-0000-4000-8000-000000001406','20000000-0000-4000-8000-000000001406',m,'reply',array['VERIFIED_ANSWER']);
 if app_private.record_engagement_lead(d) is not null then raise exception 'unsafe evidence for %',body; end if;
end loop;
end $$;
rollback;
