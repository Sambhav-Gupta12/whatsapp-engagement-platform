-- Local development only. These fictional NANP 555-01xx numbers are reserved for fiction.
insert into public.customers (id, phone_e164, display_name, preferred_language, is_test)
values
  ('10000000-0000-4000-8000-000000000001', '+12025550101', 'Fictional customer Asha', 'hi', true),
  ('10000000-0000-4000-8000-000000000002', '+12025550102', 'Fictional customer Kabir', 'hinglish', true)
on conflict (id) do nothing;

insert into public.communication_consent_events
  (customer_id, decision, source, evidence_reference, occurred_at)
values
  ('10000000-0000-4000-8000-000000000002', 'revoked', 'development_seed', 'fictional-opt-out-kabir', '2026-01-01 00:00:00+00')
on conflict (customer_id, channel, source, evidence_reference) do nothing;

insert into public.tags (id, name)
values ('20000000-0000-4000-8000-000000000001', 'fictional-demo')
on conflict (id) do nothing;

insert into public.segments (id, name, description)
values ('30000000-0000-4000-8000-000000000001', 'Fictional demo customers', 'Local development fixtures')
on conflict (id) do nothing;

insert into public.customer_tags (customer_id, tag_id)
values
  ('10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001'),
  ('10000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000001')
on conflict do nothing;

insert into public.segment_customers (segment_id, customer_id)
values
  ('30000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001'),
  ('30000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002')
on conflict do nothing;
