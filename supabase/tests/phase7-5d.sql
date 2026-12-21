begin;
insert into public.customers(id,phone_e164,display_name,is_test) values
 ('aa000000-0000-4000-8000-0000000000d1','+15550000901','Memory One',true),
 ('aa000000-0000-4000-8000-0000000000d2','+15550000902','Memory Two',true);
insert into public.conversations(id,customer_id,business_phone_number_id) values
 ('bb000000-0000-4000-8000-0000000000d1','aa000000-0000-4000-8000-0000000000d1','123456'),
 ('bb000000-0000-4000-8000-0000000000d2','aa000000-0000-4000-8000-0000000000d2','123456');
insert into public.whatsapp_templates(id,business_account_id,provider_template_id,name,
 language_code,category,approval_status,components,synced_at) values
 ('dd000000-0000-4000-8000-0000000000d1','business-1','premium-d','premium',
  'en','marketing','approved','[]',now());
insert into public.messages(id,conversation_id,customer_id,direction,sender_type,
 message_type,status,provider_message_id,provider_occurred_at,created_at,body) values
 ('cc000000-0000-4000-8000-0000000000d1','bb000000-0000-4000-8000-0000000000d1',
  'aa000000-0000-4000-8000-0000000000d1','inbound','customer','text','received','memory-1',
  now()-interval '3 days',now()-interval '3 days','My budget is 1500. I like Premium.'),
 ('cc000000-0000-4000-8000-0000000000d2','bb000000-0000-4000-8000-0000000000d1',
  'aa000000-0000-4000-8000-0000000000d1','inbound','customer','text','received','memory-2',
  now()-interval '2 days',now()-interval '2 days','My budget is now 600. I no longer want Premium.'),
 ('cc000000-0000-4000-8000-0000000000d3','bb000000-0000-4000-8000-0000000000d1',
  'aa000000-0000-4000-8000-0000000000d1','inbound','customer','text','received','memory-3',
  now()-interval '1 day',now()-interval '1 day','I also like Basic.'),
 ('cc000000-0000-4000-8000-0000000000d5','bb000000-0000-4000-8000-0000000000d1',
  'aa000000-0000-4000-8000-0000000000d1','inbound','customer','text','received','memory-5',
  now()-interval '12 hours',now()-interval '12 hours','I am interested in Premium again.'),
 ('cc000000-0000-4000-8000-0000000000d4','bb000000-0000-4000-8000-0000000000d2',
  'aa000000-0000-4000-8000-0000000000d2','inbound','customer','text','received','memory-4',
  now()-interval '1 day',now()-interval '1 day','Other customer');
insert into public.customer_memories(customer_id,source_message_id,kind,memory_key,value,observed_at)
 values('aa000000-0000-4000-8000-0000000000d1',
 'cc000000-0000-4000-8000-0000000000d1','interest','legacy','"Premium"',now()-interval '3 days');
-- Legacy rows inserted after migration are not migrated automatically; emulate
-- an upgrade by marking the historical row unresolved for relevance checks.
update public.customer_memories set status='resolved' where memory_key='legacy';
do $$ declare v_old uuid; v_new uuid;
begin
 v_old:=public.resolve_customer_memory('aa000000-0000-4000-8000-0000000000d1',
  'cc000000-0000-4000-8000-0000000000d1','budget','monthly','1500','positive','b-old');
 v_new:=public.resolve_customer_memory('aa000000-0000-4000-8000-0000000000d1',
  'cc000000-0000-4000-8000-0000000000d2','budget','monthly','600','positive','b-new');
 if not exists(select 1 from public.customer_memories where id=v_old
   and status='superseded' and superseded_by=v_new) then raise exception 'budget history'; end if;
 if public.resolve_customer_memory('aa000000-0000-4000-8000-0000000000d1',
  'cc000000-0000-4000-8000-0000000000d2','budget','monthly','600','positive','b-new')<>v_new
  then raise exception 'duplicate was not idempotent'; end if;
 perform public.resolve_customer_memory('aa000000-0000-4000-8000-0000000000d1',
  'cc000000-0000-4000-8000-0000000000d1','budget','monthly','1200','positive','b-late');
 if (select count(*) from public.customer_memories where customer_id='aa000000-0000-4000-8000-0000000000d1'
   and kind='budget' and status='active')<>1 then raise exception 'older budget reactivated'; end if;
 perform public.resolve_customer_memory('aa000000-0000-4000-8000-0000000000d1',
  'cc000000-0000-4000-8000-0000000000d1','interest','premium','Premium','positive','i-old');
 perform public.resolve_customer_memory('aa000000-0000-4000-8000-0000000000d1',
  'cc000000-0000-4000-8000-0000000000d2','interest','premium','Premium','negative','i-new');
 perform public.resolve_customer_memory('aa000000-0000-4000-8000-0000000000d1',
  'cc000000-0000-4000-8000-0000000000d3','interest','basic','Basic','positive','i-basic');
 perform public.resolve_customer_memory('aa000000-0000-4000-8000-0000000000d1',
  'cc000000-0000-4000-8000-0000000000d1','preference','language','English','positive','l-old');
 perform public.resolve_customer_memory('aa000000-0000-4000-8000-0000000000d1',
  'cc000000-0000-4000-8000-0000000000d2','preference','language','Hindi','positive','l-new');
 perform public.resolve_customer_memory('aa000000-0000-4000-8000-0000000000d1',
  'cc000000-0000-4000-8000-0000000000d1','requirement','reports','reports','positive','r-old');
 perform public.resolve_customer_memory('aa000000-0000-4000-8000-0000000000d1',
  'cc000000-0000-4000-8000-0000000000d2','requirement','reports','reports','negative','r-new');
 if exists(select 1 from public.customer_memories where customer_id='aa000000-0000-4000-8000-0000000000d1'
   and kind='requirement' and status='active') or
   (select value #>> '{}' from public.customer_memories where customer_id='aa000000-0000-4000-8000-0000000000d1'
    and kind='preference' and subject='language' and status='active')<>'Hindi'
   then raise exception 'language or withdrawal state'; end if;
 if app_private.campaign_memory_reason('aa000000-0000-4000-8000-0000000000d1','premium')<>'NEGATIVE_INTEREST'
   or app_private.campaign_memory_reason('aa000000-0000-4000-8000-0000000000d1',null,
       'dd000000-0000-4000-8000-0000000000d1')<>'NEGATIVE_INTEREST'
   or app_private.campaign_memory_reason('aa000000-0000-4000-8000-0000000000d1','basic') is not null
   or app_private.campaign_memory_reason('aa000000-0000-4000-8000-0000000000d1','other')<>'IRRELEVANT_CAMPAIGN'
   then raise exception 'campaign relevance'; end if;
 perform public.resolve_customer_memory('aa000000-0000-4000-8000-0000000000d1',
  'cc000000-0000-4000-8000-0000000000d5','interest','premium','Premium','positive','i-again');
 if app_private.campaign_memory_reason('aa000000-0000-4000-8000-0000000000d1','premium') is not null
   then raise exception 'new positive did not replace rejection'; end if;
 perform public.resolve_customer_memory('aa000000-0000-4000-8000-0000000000d1',
  'cc000000-0000-4000-8000-0000000000d5','interest','premium','Earlier Premium enquiry','neutral','i-neutral');
 if app_private.campaign_memory_reason('aa000000-0000-4000-8000-0000000000d1','premium') is not null
   then raise exception 'neutral observation replaced current interest'; end if;
 perform public.resolve_customer_memory('aa000000-0000-4000-8000-0000000000d1',
  'cc000000-0000-4000-8000-0000000000d2','budget','monthly','700','positive','b-conflict');
 if exists(select 1 from public.customer_memories where customer_id='aa000000-0000-4000-8000-0000000000d1'
   and kind='budget' and status='active') then raise exception 'ambiguous budget remained current'; end if;
 begin
  perform public.resolve_customer_memory('aa000000-0000-4000-8000-0000000000d1',
   'cc000000-0000-4000-8000-0000000000d4','interest','other','Other','positive','cross');
  raise exception 'cross customer source accepted';
 exception when sqlstate 'P0001' then null; end;
end $$;
-- Exact monthly-budget update from the personalization regression.
insert into public.messages(id,conversation_id,customer_id,direction,sender_type,
  message_type,status,provider_message_id,provider_occurred_at,created_at,body)
select id::uuid,'bb000000-0000-4000-8000-0000000000d1','aa000000-0000-4000-8000-0000000000d1',
  'inbound','customer','text','received','recall-' || id,stamp,stamp,body from (values
  ('cc000000-0000-4000-8000-0000000000d6',now()-interval '2 minutes','My monthly budget is 600 rupees.'),
  ('cc000000-0000-4000-8000-0000000000d7',now()-interval '1 minute','Actually, my budget is now 1200 rupees per month.')
) as fixture(id,stamp,body);
do $$ declare old_id uuid; current_id uuid;
begin
  old_id := public.resolve_customer_memory('aa000000-0000-4000-8000-0000000000d1',
    'cc000000-0000-4000-8000-0000000000d6','budget','monthly','INR 600','positive','recall-600');
  current_id := public.resolve_customer_memory('aa000000-0000-4000-8000-0000000000d1',
    'cc000000-0000-4000-8000-0000000000d7','budget','monthly','INR 1200','positive','recall-1200');
  if not exists(select 1 from public.customer_memories where id=old_id and status='superseded'
      and superseded_by=current_id) or not exists(select 1 from public.customer_memories where
      id=current_id and status='active' and value #>> '{}'='INR 1200') then
    raise exception 'updated monthly budget not authoritative';
  end if;
end $$;
rollback;
