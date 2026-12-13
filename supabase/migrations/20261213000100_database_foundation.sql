create schema app_private;
revoke all on schema app_private from public, anon, authenticated, service_role;

create function app_private.set_updated_at() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := statement_timestamp();
  return new;
end;
$$;

revoke all on function app_private.set_updated_at() from public, anon, authenticated, service_role;

create table public.staff_profiles (
  user_id uuid primary key references auth.users (id),
  display_name text not null check (btrim(display_name) <> ''),
  role text not null check (role in ('admin', 'agent')),
  status text not null default 'active' check (status in ('active', 'disabled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  phone_e164 text not null unique check (phone_e164 ~ '^[+][1-9][0-9]{1,14}$'),
  display_name text not null check (btrim(display_name) <> ''),
  preferred_language text check (preferred_language in ('en', 'hi', 'hinglish')),
  status text not null default 'active' check (status in ('active', 'archived')),
  is_test boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.communication_consent_events (
  id bigint generated always as identity primary key,
  customer_id uuid not null references public.customers (id),
  channel text not null default 'whatsapp' check (channel = 'whatsapp'),
  decision text not null check (decision in ('granted', 'revoked')),
  source text not null check (btrim(source) <> ''),
  evidence_reference text not null check (btrim(evidence_reference) <> ''),
  recorded_by uuid references public.staff_profiles (user_id),
  occurred_at timestamptz not null,
  created_at timestamptz not null default now(),
  unique (customer_id, channel, source, evidence_reference)
);

create index communication_consent_latest_idx
  on public.communication_consent_events (customer_id, channel, occurred_at desc, id desc);

create table public.tags (
  id uuid primary key default gen_random_uuid(),
  name text not null check (btrim(name) <> ''),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index tags_name_idx on public.tags (lower(btrim(name)));

create table public.customer_tags (
  customer_id uuid references public.customers (id) on delete cascade,
  tag_id uuid references public.tags (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (customer_id, tag_id)
);

create index customer_tags_tag_idx on public.customer_tags (tag_id, customer_id);

create table public.segments (
  id uuid primary key default gen_random_uuid(),
  name text not null check (btrim(name) <> ''),
  description text,
  status text not null default 'active' check (status in ('active', 'archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index segments_name_idx on public.segments (lower(btrim(name)));

create table public.segment_customers (
  segment_id uuid references public.segments (id) on delete cascade,
  customer_id uuid references public.customers (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (segment_id, customer_id)
);

create index segment_customers_customer_idx on public.segment_customers (customer_id, segment_id);

create table public.whatsapp_templates (
  id uuid primary key default gen_random_uuid(),
  business_account_id text not null check (btrim(business_account_id) <> ''),
  provider_template_id text,
  name text not null check (name ~ '^[a-z0-9_]+$'),
  language_code text not null check (btrim(language_code) <> ''),
  category text not null check (category in ('marketing', 'utility', 'authentication')),
  approval_status text not null default 'pending'
    check (approval_status in ('pending', 'approved', 'rejected', 'paused', 'disabled', 'unknown')),
  components jsonb not null check (jsonb_typeof(components) = 'array'),
  synced_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_account_id, name, language_code),
  unique (business_account_id, provider_template_id),
  check (approval_status <> 'approved' or (provider_template_id is not null and synced_at is not null))
);

create table public.campaigns (
  id uuid primary key default gen_random_uuid(),
  name text not null check (btrim(name) <> ''),
  template_id uuid not null references public.whatsapp_templates (id),
  segment_id uuid references public.segments (id),
  created_by uuid not null references public.staff_profiles (user_id),
  status text not null default 'draft'
    check (status in ('draft', 'scheduled', 'running', 'completed', 'cancelled', 'failed')),
  scheduled_at timestamptz,
  started_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status <> 'scheduled' or scheduled_at is not null)
);

create index campaigns_schedule_idx on public.campaigns (scheduled_at, id)
  where status = 'scheduled';

create table public.campaign_recipients (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns (id),
  customer_id uuid not null references public.customers (id),
  status text not null default 'pending'
    check (status in ('pending', 'queued', 'submitted', 'skipped', 'failed')),
  outcome_code text,
  template_parameters jsonb not null default '{}' check (jsonb_typeof(template_parameters) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (campaign_id, customer_id),
  unique (id, customer_id)
);

create index campaign_recipients_dispatch_idx on public.campaign_recipients (campaign_id, status, id);
create index campaign_recipients_customer_idx on public.campaign_recipients (customer_id);

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers (id),
  business_phone_number_id text not null check (btrim(business_phone_number_id) <> ''),
  status text not null default 'open' check (status in ('open', 'closed')),
  assigned_to uuid references public.staff_profiles (user_id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (customer_id, business_phone_number_id),
  unique (id, customer_id)
);

create index conversations_inbox_idx on public.conversations (status, updated_at desc, id);
create index conversations_assignee_idx on public.conversations (assigned_to, status);

create table public.conversation_handoffs (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id),
  reason text not null check (btrim(reason) <> ''),
  summary text not null check (btrim(summary) <> ''),
  requested_at timestamptz not null default now(),
  accepted_at timestamptz,
  accepted_by uuid references public.staff_profiles (user_id),
  closed_at timestamptz,
  check ((accepted_at is null) = (accepted_by is null)),
  check (accepted_at >= requested_at),
  check (closed_at >= coalesce(accepted_at, requested_at))
);

create unique index conversation_handoffs_open_idx on public.conversation_handoffs (conversation_id)
  where closed_at is null;
create index conversation_handoffs_history_idx
  on public.conversation_handoffs (conversation_id, requested_at desc);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null,
  customer_id uuid not null,
  campaign_recipient_id uuid,
  template_id uuid references public.whatsapp_templates (id),
  staff_user_id uuid references public.staff_profiles (user_id),
  direction text not null check (direction in ('inbound', 'outbound')),
  sender_type text not null check (sender_type in ('customer', 'agent', 'ai', 'system')),
  message_type text not null check (message_type in ('text', 'template', 'media', 'interactive', 'unsupported')),
  status text not null check (status in ('received', 'queued', 'sent', 'delivered', 'read', 'failed')),
  provider_message_id text unique check (btrim(provider_message_id) <> ''),
  send_key text unique check (btrim(send_key) <> ''),
  body text,
  provider_occurred_at timestamptz,
  sent_at timestamptz,
  delivered_at timestamptz,
  read_at timestamptz,
  failed_at timestamptz,
  failure_code text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, customer_id),
  foreign key (conversation_id, customer_id) references public.conversations (id, customer_id),
  foreign key (campaign_recipient_id, customer_id) references public.campaign_recipients (id, customer_id),
  check ((sender_type = 'agent') = (staff_user_id is not null)),
  check ((message_type = 'template') = (template_id is not null)),
  check (
    (direction = 'inbound' and sender_type = 'customer' and status = 'received'
      and provider_message_id is not null and provider_occurred_at is not null and send_key is null
      and campaign_recipient_id is null and template_id is null)
    or
    (direction = 'outbound' and sender_type <> 'customer' and status <> 'received' and send_key is not null)
  ),
  check (campaign_recipient_id is null or template_id is not null)
);

create index messages_conversation_history_idx on public.messages (conversation_id, created_at desc, id);
create index messages_service_window_idx on public.messages (conversation_id, provider_occurred_at desc)
  where direction = 'inbound';
create index messages_customer_send_idx on public.messages (customer_id, sent_at desc)
  where direction = 'outbound' and sent_at is not null;
create index messages_campaign_recipient_idx on public.messages (campaign_recipient_id)
  where campaign_recipient_id is not null;

create table public.leads (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers (id),
  campaign_recipient_id uuid,
  assigned_to uuid references public.staff_profiles (user_id),
  status text not null default 'new'
    check (status in ('new', 'contacted', 'qualified', 'converted', 'lost')),
  purchase_intent text not null default 'unknown'
    check (purchase_intent in ('unknown', 'low', 'medium', 'high')),
  converted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, customer_id),
  foreign key (campaign_recipient_id, customer_id) references public.campaign_recipients (id, customer_id),
  check ((status = 'converted') = (converted_at is not null))
);

create index leads_customer_idx on public.leads (customer_id, created_at desc);
create index leads_worklist_idx on public.leads (assigned_to, status, updated_at desc);

create table public.lead_activities (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads (id),
  actor_id uuid references public.staff_profiles (user_id),
  activity_type text not null check (activity_type in ('note', 'status_change', 'intent_change', 'assignment')),
  notes text,
  details jsonb not null default '{}' check (jsonb_typeof(details) = 'object'),
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index lead_activities_history_idx on public.lead_activities (lead_id, occurred_at desc);

create table public.follow_ups (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers (id),
  lead_id uuid,
  assigned_to uuid references public.staff_profiles (user_id),
  status text not null default 'scheduled'
    check (status in ('scheduled', 'completed', 'cancelled', 'skipped')),
  reason text not null check (btrim(reason) <> ''),
  due_at timestamptz not null,
  finished_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (lead_id, customer_id) references public.leads (id, customer_id),
  check ((status = 'scheduled') = (finished_at is null))
);

create index follow_ups_due_idx on public.follow_ups (due_at, id) where status = 'scheduled';
create index follow_ups_customer_idx on public.follow_ups (customer_id, due_at desc);

create table public.jobs (
  id uuid primary key default gen_random_uuid(),
  type text not null check (btrim(type) <> ''),
  idempotency_key text not null unique check (btrim(idempotency_key) <> ''),
  payload jsonb not null default '{}' check (jsonb_typeof(payload) = 'object'),
  follow_up_id uuid references public.follow_ups (id),
  status text not null default 'queued'
    check (status in ('queued', 'running', 'succeeded', 'failed', 'cancelled')),
  attempts integer not null default 0,
  max_attempts integer not null default 5 check (max_attempts > 0),
  run_at timestamptz not null default now(),
  lease_token uuid,
  lease_expires_at timestamptz,
  finished_at timestamptz,
  last_error_code text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (attempts between 0 and max_attempts),
  check (status <> 'queued' or attempts < max_attempts),
  check ((status = 'running') = (lease_token is not null)),
  check ((status = 'running') = (lease_expires_at is not null)),
  check ((status in ('succeeded', 'failed', 'cancelled')) = (finished_at is not null))
);

create index jobs_due_idx on public.jobs (run_at, id) where status = 'queued';
create index jobs_expired_lease_idx on public.jobs (lease_expires_at, id) where status = 'running';
create index jobs_follow_up_idx on public.jobs (follow_up_id) where follow_up_id is not null;

create table public.customer_memories (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers (id),
  source_message_id uuid,
  kind text not null check (kind in ('preference', 'commitment', 'fact')),
  memory_key text not null check (btrim(memory_key) <> ''),
  value jsonb not null check (value <> 'null'::jsonb),
  status text not null default 'active' check (status in ('active', 'resolved', 'superseded')),
  observed_at timestamptz not null,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (source_message_id, customer_id) references public.messages (id, customer_id),
  check (expires_at > observed_at)
);

create unique index customer_memories_active_idx
  on public.customer_memories (customer_id, kind, memory_key) where status = 'active';
create index customer_memories_history_idx on public.customer_memories (customer_id, observed_at desc);

create table public.knowledge_articles (
  id uuid primary key default gen_random_uuid(),
  article_key text not null check (btrim(article_key) <> ''),
  language text not null check (language in ('en', 'hi', 'hinglish')),
  title text not null check (btrim(title) <> ''),
  body text not null check (btrim(body) <> ''),
  source_reference text not null check (btrim(source_reference) <> ''),
  status text not null default 'draft' check (status in ('draft', 'verified', 'archived')),
  verified_by uuid references public.staff_profiles (user_id),
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (article_key, language),
  check ((verified_at is null) = (verified_by is null)),
  check (status <> 'verified' or verified_at is not null)
);

create index knowledge_articles_verified_idx on public.knowledge_articles (language, article_key)
  where status = 'verified';

create table public.webhook_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null default 'whatsapp' check (provider = 'whatsapp'),
  dedupe_key text not null check (btrim(dedupe_key) <> ''),
  event_type text not null check (btrim(event_type) <> ''),
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  status text not null default 'pending'
    check (status in ('pending', 'processed', 'ignored', 'failed')),
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  last_error_code text,
  unique (provider, dedupe_key),
  check ((status in ('processed', 'ignored')) = (processed_at is not null))
);

create index webhook_events_pending_idx on public.webhook_events (received_at, id)
  where status = 'pending';


-- Revoke Supabase's legacy default table grants before granting the application roles access.
do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'staff_profiles', 'customers', 'communication_consent_events', 'tags',
    'customer_tags', 'segments', 'segment_customers', 'whatsapp_templates',
    'campaigns', 'campaign_recipients', 'conversations', 'conversation_handoffs',
    'messages', 'leads', 'lead_activities', 'follow_ups', 'jobs', 'customer_memories',
    'knowledge_articles', 'webhook_events'
  ] loop
    execute format('alter table public.%I enable row level security', table_name);
    execute format('revoke all on table public.%I from public, anon, authenticated, service_role', table_name);
  end loop;

  foreach table_name in array array[
    'staff_profiles', 'customers', 'tags', 'segments', 'whatsapp_templates',
    'campaigns', 'campaign_recipients', 'conversations', 'messages', 'leads',
    'follow_ups', 'jobs', 'customer_memories', 'knowledge_articles'
  ] loop
    execute format(
      'create trigger set_updated_at before update on public.%I for each row execute function app_private.set_updated_at()',
      table_name
    );
  end loop;
end;
$$;

grant select on public.staff_profiles to authenticated;
create policy staff_read_own_active_profile on public.staff_profiles
  for select to authenticated
  using (
    (select auth.uid()) = user_id
    and status = 'active'
    and ((select auth.jwt()) ->> 'is_anonymous') is distinct from 'true'
  );

grant select, insert, update on
  public.customers, public.tags, public.segments, public.whatsapp_templates,
  public.campaigns, public.campaign_recipients, public.conversations,
  public.conversation_handoffs, public.messages, public.leads, public.follow_ups,
  public.jobs, public.customer_memories, public.knowledge_articles, public.webhook_events
to service_role;

grant select, insert, delete on public.customer_tags, public.segment_customers to service_role;
grant select, insert on public.communication_consent_events, public.lead_activities to service_role;
revoke all on sequence public.communication_consent_events_id_seq
  from public, anon, authenticated, service_role;
grant usage on sequence public.communication_consent_events_id_seq to service_role;
