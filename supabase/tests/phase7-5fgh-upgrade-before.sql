-- Seed every activity type accepted immediately before migration 007.
insert into auth.users(id,email) values
  ('10000000-0000-4000-8000-000000000071','upgrade-operator@example.invalid');
insert into public.staff_profiles(user_id,display_name,role) values
  ('10000000-0000-4000-8000-000000000071','Upgrade Operator','admin');
insert into public.customers(id,phone_e164,display_name,is_test) values
  ('20000000-0000-4000-8000-000000000071','+15550000771','Upgrade Test',true);
insert into public.leads(id,customer_id,assigned_to) values
  ('70000000-0000-4000-8000-000000000071',
   '20000000-0000-4000-8000-000000000071',
   '10000000-0000-4000-8000-000000000071');
insert into public.lead_activities(id,lead_id,actor_id,activity_type,details) values
  ('71000000-0000-4000-8000-000000000071','70000000-0000-4000-8000-000000000071',
   '10000000-0000-4000-8000-000000000071','note','{"historical":"note"}'),
  ('71000000-0000-4000-8000-000000000072','70000000-0000-4000-8000-000000000071',
   '10000000-0000-4000-8000-000000000071','status_change','{"historical":"status_change"}'),
  ('71000000-0000-4000-8000-000000000073','70000000-0000-4000-8000-000000000071',
   '10000000-0000-4000-8000-000000000071','intent_change','{"historical":"intent_change"}'),
  ('71000000-0000-4000-8000-000000000074','70000000-0000-4000-8000-000000000071',
   '10000000-0000-4000-8000-000000000071','assignment','{"historical":"assignment"}'),
  ('71000000-0000-4000-8000-000000000075','70000000-0000-4000-8000-000000000071',
   '10000000-0000-4000-8000-000000000071','follow_up','{"historical":"follow_up"}');
