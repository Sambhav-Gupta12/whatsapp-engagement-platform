# Phase 1 database and authentication

## Phase 7.5 migration sequence

Apply the existing foundation and feature migrations in timestamp order, followed by `20261216000100` through `20261216000900`. The final additions are `20261216000800_recurring_campaigns.sql` for daily configurations, occurrence links, run events, and structured-memory template parameters, then `20261216000900_operational_visibility.sql` for the bounded admin queue read model. The new `supabase/tests/run-phase7-5ijk.mjs` applies the full chain to disposable embedded PostgreSQL. Previously applied migrations and historical records are preserved.

The migration in [supabase/migrations](../supabase/migrations) creates the application's PostgreSQL tables. Apply it through Supabase migration tooling to a development database first. Supabase Auth owns identity and credential storage.

## Schema

| Area | Tables and relationships |
| --- | --- |
| Staff | `staff_profiles` uses the Supabase Auth user UUID as its primary key. Each profile has one role (`admin` or `agent`) and an active or disabled status. |
| Customers and consent | `customers` uses a unique E.164 phone number. `communication_consent_events` records a customer's WhatsApp grants and revocations with source, evidence reference, occurrence time, and optional staff recorder. |
| Targeting | `customer_tags` and `segment_customers` are many-to-many junctions. Segments hold explicit membership; a campaign's recipient records preserve the resulting audience if membership changes. |
| Templates and campaigns | `whatsapp_templates` stores the Meta business account, provider template ID, language, components, and approval state. `campaigns` references a template and optionally a segment. Each customer appears at most once in `campaign_recipients` per campaign. |
| Conversations and messages | `conversations` identifies a customer and WhatsApp business number. `messages` records direction, sender, provider timestamps, delivery state, and optional campaign recipient and template. `conversation_handoffs` stores summaries, assignment acceptance, and close times, with one open handoff per conversation. |
| Leads | `leads` stores customer, assigned staff, stage, purchase intent, and conversion time. `lead_activities` records the timeline of changes and notes. A lead can attribute its origin to a campaign recipient. |
| Follow-ups and jobs | `follow_ups` records a customer commitment or scheduled touch, optional lead, due time, and outcome. `jobs` stores a unique idempotency key, run time, attempt limit, lease token and expiry, and terminal status. Jobs can reference follow-ups. |
| Memory and knowledge | `customer_memories` stores typed facts, preferences, and commitments with optional message provenance and expiry. It permits one active value per customer, kind, and key. `knowledge_articles` stores language variants with a source reference and staff verification. |
| Webhooks | `webhook_events` stores provider-scoped dedupe keys, payloads, processing state, and timing. Persist only signature-verified events when webhook handling is implemented. |

Foreign keys preserve audit history. Composite foreign keys prevent cross-customer attribution when a message, recipient, lead, or memory references another record. Timestamps use `timestamptz`, and mutable records receive database-managed `updated_at` values. Indexes cover conversation and lead history, the latest inbound message, consent lookup, campaign and follow-up scheduling, and queued or leased jobs.

Resolve current consent from events whose `occurred_at` is at or before dispatch time, ordered by `occurred_at DESC, id DESC`. No grant means no proactive outreach. Event evidence references are scoped to customer, channel, and source for deduplication. Campaign recipient status tracks dispatch. The linked messages hold delivery/read/failure status and timestamps. Later sending code must recheck consent, opt-outs, test-customer flags, template approval, the service window, and frequency rules when dispatching. Job leasing, retries, message status transitions, and dispatch belong to later phases.

## Access model

- The API verifies bearer access tokens through Supabase Auth `getUser(token)`. It looks up the active staff profile using the caller's token so RLS applies. The database profile supplies the role on each request. [Supabase getUser reference](https://supabase.com/docs/reference/javascript/auth-getuser)
- Both roles can call `GET /api/v1/auth/me`. Only admins can call `GET /api/v1/admin/access`. Invalid or missing credentials receive HTTP 401, an insufficient role or missing active profile receives HTTP 403, and an auth dependency failure receives HTTP 503. The health endpoint remains public.
- The migration enables RLS on every application table and replaces inherited default grants. Signed-in users can read only their own active profile. Anonymous identities and other direct user access are denied. Provision and change staff profiles with a trusted database administrator. Disable a profile to remove access, while retaining the identity used by historical records. [Supabase RLS guide](https://supabase.com/docs/guides/database/postgres/row-level-security)
- The Phase 1 API uses a publishable key (or legacy anon key). The database grants `service_role` explicit operational table privileges for future server-side repositories and workers. RLS does not protect those queries because that role bypasses it. Future callers must enforce authorization and row scope before using privileged access, keep the key server-side, and minimize the data returned. Staff profiles are outside those grants and consent and lead activity history are append-only for the service role. Customer lifecycle operations should archive records, with privileged retention workflows defined separately. [Supabase data security guide](https://supabase.com/docs/guides/database/secure-data)

## Local setup and verification

Install the Supabase CLI, Docker, and `psql`. From the repository root, run `supabase init` once if the local project has no CLI config, then `supabase start` and `supabase status`. The CLI applies migrations and the default seed during initial setup. For an existing local stack, apply pending migrations with `supabase migration up` targeting the local database. [Supabase local development workflow](https://supabase.com/docs/guides/local-development/cli-workflows)

[seed.sql](../supabase/seed.sql) is for a disposable local database. It creates two fictional customers with reserved phone numbers, assigns demo tags and segment membership, and grants no messaging consent. The seed creates no Auth accounts.

1. Create a disposable test user through local Studio's Authentication page. Copy that user's UUID and provision an application profile as a database administrator. Change the UUID placeholder and choose the role you want to verify.

   ```sql
   insert into public.staff_profiles (user_id, display_name, role)
   values ('<auth-user-uuid>', 'Local Test Agent', 'agent');
   ```

2. Set `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` in `backend/.env` using the local URL and publishable key from `supabase status`. Production requires both settings and an HTTPS project URL. Start the backend with `npm run dev` from `backend/`.
3. Sign in as the disposable Auth user and pass its access token in `Authorization: Bearer <access-token>` to the protected routes. `GET /api/v1/auth/me` returns the profile. Verify an agent receives HTTP 403 at `GET /api/v1/admin/access`.
4. Run the SQL assertions against the disposable local database using its connection URL. The tests use a transaction and roll back their fixtures.

   ```powershell
   psql $env:LOCAL_SUPABASE_DB_URL -v ON_ERROR_STOP=1 -f supabase/tests/phase1.sql
   ```

Backend tests use mocked Supabase HTTP responses and run via `npm test` in `backend/`. See [PROGRESS.md](../PROGRESS.md) for the verification performed.
