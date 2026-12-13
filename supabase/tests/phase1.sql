-- Run against a disposable database after applying the migrations.
\set ON_ERROR_STOP on
begin;

insert into auth.users (id, email) values
  ('aa000000-0000-4000-8000-000000000001', 'phase1-admin@example.invalid'),
  ('aa000000-0000-4000-8000-000000000002', 'phase1-agent@example.invalid'),
  ('aa000000-0000-4000-8000-000000000003', 'phase1-disabled@example.invalid');

insert into public.staff_profiles (user_id, display_name, role, status) values
  ('aa000000-0000-4000-8000-000000000001', 'Test Admin', 'admin', 'active'),
  ('aa000000-0000-4000-8000-000000000002', 'Test Agent', 'agent', 'active'),
  ('aa000000-0000-4000-8000-000000000003', 'Disabled Agent', 'agent', 'disabled');

do $$
begin
  if exists (
    select from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname in (
      'staff_profiles', 'customers', 'communication_consent_events', 'tags',
      'customer_tags', 'segments', 'segment_customers', 'whatsapp_templates',
      'campaigns', 'campaign_recipients', 'conversations', 'conversation_handoffs',
      'messages', 'leads', 'lead_activities', 'follow_ups', 'jobs', 'customer_memories',
      'knowledge_articles', 'webhook_events'
    ) and not c.relrowsecurity
  ) then
    raise exception 'RLS must be enabled on all Phase 1 tables';
  end if;
end;
$$;

set local role anon;
do $$
begin
  begin
    perform 1 from public.staff_profiles;
    raise exception 'Anonymous profile access unexpectedly succeeded';
  exception when insufficient_privilege then null;
  end;
end;
$$;
reset role;

set local role authenticated;
set local request.jwt.claim.sub = 'aa000000-0000-4000-8000-000000000002';
set local request.jwt.claims = '{"sub":"aa000000-0000-4000-8000-000000000002","role":"authenticated","is_anonymous":false}';
do $$
begin
  if (select array_agg(role) from public.staff_profiles) is distinct from array['agent'] then
    raise exception 'Authenticated user must see only their own active agent profile';
  end if;

  begin
    update public.staff_profiles set role = 'admin';
    raise exception 'Self-promotion unexpectedly succeeded';
  exception when insufficient_privilege then null;
  end;

  begin
    perform 1 from public.customers;
    raise exception 'Direct authenticated customer access unexpectedly succeeded';
  exception when insufficient_privilege then null;
  end;
end;
$$;

set local request.jwt.claims = '{"sub":"aa000000-0000-4000-8000-000000000002","role":"authenticated","is_anonymous":true}';
do $$
begin
  if exists (select from public.staff_profiles) then
    raise exception 'An anonymous Auth identity must see no staff profile';
  end if;
end;
$$;

set local request.jwt.claim.sub = 'aa000000-0000-4000-8000-000000000003';
set local request.jwt.claims = '{"sub":"aa000000-0000-4000-8000-000000000003","role":"authenticated","is_anonymous":false}';
do $$
begin
  if exists (select from public.staff_profiles) then
    raise exception 'A disabled staff profile must be invisible';
  end if;
end;
$$;
reset role;

set local role service_role;
do $$
<<phase1>>
declare
  customer_id uuid;
  other_customer_id uuid;
  conversation_id uuid;
  message_id uuid;
begin
  insert into public.customers (phone_e164, display_name, is_test)
    values ('+12025550191', 'Fictional SQL Test Customer', true) returning id into customer_id;
  insert into public.customers (phone_e164, display_name, is_test)
    values ('+12025550192', 'Another Fictional SQL Test Customer', true) returning id into other_customer_id;

  begin
    insert into public.customers (phone_e164, display_name) values ('+12025550191', 'Duplicate');
    raise exception 'Duplicate phone unexpectedly accepted';
  exception when unique_violation then null;
  end;

  insert into public.communication_consent_events (customer_id, decision, source, evidence_reference, occurred_at)
  values
    (customer_id, 'granted', 'test', 'grant', '2026-01-01 00:00:00+00'),
    (customer_id, 'revoked', 'test', 'revoke', '2026-01-02 00:00:00+00');
  if (select e.decision from public.communication_consent_events e
      where e.customer_id = phase1.customer_id order by e.occurred_at desc, e.id desc limit 1)
      is distinct from 'revoked' then
    raise exception 'The latest consent decision must be the opt-out';
  end if;

  begin
    update public.communication_consent_events set decision = 'granted';
    raise exception 'Service role unexpectedly rewrote consent history';
  exception when insufficient_privilege then null;
  end;

  begin
    update public.staff_profiles set role = 'admin';
    raise exception 'Service role unexpectedly changed staff authorization';
  exception when insufficient_privilege then null;
  end;

  insert into public.conversations (customer_id, business_phone_number_id)
    values (customer_id, 'test-phone-id') returning id into conversation_id;
  insert into public.messages
    (conversation_id, customer_id, direction, sender_type, message_type, status, provider_message_id, provider_occurred_at)
    values (conversation_id, customer_id, 'inbound', 'customer', 'text', 'received', 'fake-wamid', now())
    returning id into message_id;
  begin
    insert into public.customer_memories (customer_id, source_message_id, kind, memory_key, value, observed_at)
      values (other_customer_id, message_id, 'fact', 'test', 'true', now());
    raise exception 'Cross-customer message provenance unexpectedly accepted';
  exception when foreign_key_violation then null;
  end;

  insert into public.jobs (type, idempotency_key) values ('test', 'phase1-job');
  begin
    insert into public.jobs (type, idempotency_key) values ('test', 'phase1-job');
    raise exception 'Duplicate job unexpectedly accepted';
  exception when unique_violation then null;
  end;
  begin
    insert into public.jobs (type, idempotency_key, status) values ('test', 'phase1-unleased', 'running');
    raise exception 'Running job without a lease unexpectedly accepted';
  exception when check_violation then null;
  end;

  insert into public.webhook_events (dedupe_key, event_type, payload) values ('phase1-event', 'test', '{}');
  begin
    insert into public.webhook_events (dedupe_key, event_type, payload) values ('phase1-event', 'test', '{}');
    raise exception 'Duplicate webhook event unexpectedly accepted';
  exception when unique_violation then null;
  end;
end;
$$;

rollback;
