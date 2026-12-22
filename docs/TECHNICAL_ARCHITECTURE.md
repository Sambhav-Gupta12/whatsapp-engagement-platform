# Engage technical architecture

This document describes the current repository through the Phase 15B documentation review on 2026-12-22. It is a system map, not an API contract or deployment runbook. For request shapes and operational procedures see [ENDPOINTS.md](ENDPOINTS.md), [operations.md](operations.md), and the feature documents in this directory. Local verification, saved synthetic Gemini results, and tester-reported restricted live WhatsApp results have different evidentiary scope; none establishes load-tested commercial operation.

## Components and trust boundaries

```mermaid
flowchart LR
  Staff -->|Supabase Auth session| UI[React/Vite frontend on Vercel]
  UI -->|Bearer token, HTTPS| API[Express API on Northflank]
  Meta[Meta WhatsApp Cloud API] -->|verification and signed webhook| API
  API -->|privileged RPC and table reads| DB[(Supabase PostgreSQL)]
  Worker[Persistent Northflank worker] <-->|claim, reserve, finish RPCs| DB
  Worker -->|Graph send| Meta
  Worker -->|bounded JSON requests| Gemini[Gemini]
  UI -->|sign-in and refresh| Auth[Supabase Auth]
  API -->|getUser and profile lookup| Auth
```

The frontend is a separate Vite application (`frontend/src/main.tsx`, `auth.tsx`, `api.ts`); it displays CRM state and makes authenticated API requests. It does not own sending or policy decisions. The Express modular monolith (`backend/src/app.ts`, `http/api-v1.ts`) groups customer, WhatsApp, campaign, conversation, CRM, knowledge, engagement, AI, and analytics routes. Its repositories call Supabase using server credentials. The separate long-running process (`backend/src/worker.ts`) polls PostgreSQL work. Mockable Graph and Gemini clients live in `backend/src/whatsapp/client.ts` and `backend/src/ai/client.ts`. There is no Redis or message broker.

The hosted arrangement recorded in `CONTEXT.md` is Vercel static frontend, separate Northflank API and worker, Supabase Auth/PostgreSQL, Meta Cloud API, and Gemini. The frontend build embeds its public API/Supabase settings; API and worker receive secrets as server environment values. The API exposes `/api/v1/health`; Meta uses GET and POST `/api/v1/webhooks/whatsapp`. This is a description of the observed restricted demonstration deployment, not a guarantee of high availability, scaling, or production readiness.

## Message lifecycle and webhook ingress

```mermaid
sequenceDiagram
  participant M as Meta
  participant A as Express API
  participant D as PostgreSQL
  participant W as Worker
  participant G as Gemini
  M->>A: Signed POST webhook (raw bytes)
  A->>A: HMAC SHA-256 and Zod parsing
  A->>D: enqueue_whatsapp_events
  A-->>M: 200 after enqueue
  W->>D: claim_whatsapp_job
  W->>D: persist inbound/status, complete job
  D->>D: enqueue inbound engagement
  W->>D: claim/prepare engagement job
  W->>G: classify, extract, draft as applicable
  W->>D: apply decision and reserve reply/follow-up
  W->>D: claim/prepare outbound job
  W->>M: send through Graph
  W->>D: finish accepted/failed/uncertain outcome
  M->>A: Later status webhook
```

Meta's GET challenge checks the configured verification token. POST uses Express `raw()` with a 1 MB limit; `verifySignature` computes HMAC over those original bytes and compares `X-Hub-Signature-256` with `timingSafeEqual` before JSON parsing or persistence (`backend/src/whatsapp/routes.ts`, `events.ts`). Zod validates the supported webhook envelope. Inbound keys use `in:<provider message id>`; receipt keys use `status:<id>:<status>`. `enqueue_whatsapp_events` persists unique events and corresponding jobs in a transaction (`20261213000300_whatsapp_webhooks.sql`). This deduplicates retries of the same parsed event; it does not claim to handle every possible Meta event type. Unknown inbound numbers can create customers without outreach consent. Text opt-out/hold phrases are classified deterministically (`opt-out.ts`) and persisted through database triggers. Receipt processing updates message state; it is separate from new outbound dispatch.

Outbound paths include synchronous staff Inbox replies through `/conversations/:id/replies`, worker campaign sends, scheduled follow-ups, and autonomous replies. A manual API reply does not need the worker. Each path reserves a message in PostgreSQL before calling the client; policy and identity checks occur at reservation and worker dispatch. The Graph client enforces restricted live recipient allowlisting at the final send boundary. A provider ID records acceptance, while later webhooks establish sent/delivered/read/failure. A timeout after a request may mean Meta accepted it: `submission_outcome=uncertain` retains the reservation and requires admin evidence-based reconciliation (`/whatsapp/outcomes/uncertain`, `/whatsapp/outcomes/:id/reconcile`), never automatic resend. See `backend/src/campaigns/dispatch.ts`, `engagement/dispatch.ts`, `engagement/auto-reply.ts`, and `whatsapp/outcome.ts`. Persisted `message_snapshots` retain the rendered outbound content and origin; a queued row alone does not prove delivery.

## Data model and transaction ownership

The 27 ordered migrations in `supabase/migrations/` define the effective local schema; later migrations replace some earlier function bodies. The Phase 11 hosted ledger matched the then-current 25 migrations. Application of the two newer migrations to hosted Supabase has not been verified in this review. The main relationships are:

| Domain | Stored relationships and invariants |
| --- | --- |
| Identity and audience | `staff_profiles.user_id` references Auth identity. `customers` has a unique E.164 number; consent events, contact preferences, marketing restrictions, tags, segments and segment membership attach to customers. |
| Campaigns | `whatsapp_templates` represent stored provider templates. `campaigns` reference templates and optional segments; `campaign_recipients` snapshot targeted customers. `recurring_campaigns` generate campaigns and `recurring_run_events` record occurrences. |
| Messaging | `conversations` join customer and business number; `messages` carry direction, status, provider ID and optional attribution. `message_snapshots` retain immutable outbound render evidence. `webhook_events` and `jobs` carry dedupe/work state. |
| Engagement and CRM | `engagement_decisions`, `customer_memories`, `customer_memory_sources`, `knowledge_articles`, `conversation_handoffs`, `leads`, `lead_activities`, and `follow_ups` preserve decisions, provenance and lifecycle evidence. |

Composite foreign keys and unique constraints guard cross-customer references and duplicate active records. See `docs/database.md` for the base schema, and the later migrations for effective behavior. Important PostgreSQL functions include `enqueue_whatsapp_events`, `claim_whatsapp_job`, `complete_whatsapp_job_with_engagement`, `apply_engagement_decision_for_job_with_automation`, `prepare_autonomous_reply_job`, `prepare_campaign_send`, `generate_due_recurring_campaign`, `resolve_customer_memory`, `analytics_report`, and `get_operational_status`. Communication policy evaluation is centralized in `app_private.evaluate_communication_policy` and enforced by `app_private.enforce_outbound_communication_policy` (latest relevant definition: `20261217000500_proactive_purpose_and_campaign_preview.sql`).

The database RPC is the transaction boundary for claims, policy evaluation, reservations, state transitions, and lead/decision persistence. External Graph and Gemini calls happen outside those database transactions. A reservation plus provider call cannot be atomic; the explicit uncertain outcome handles that gap. This design also means committed policy checks cannot recall a provider request already in flight.

## Durable worker and concurrency

`backend/src/worker.ts` rotates fairly across webhook, engagement processing, autonomous replies, campaigns, follow-ups, and recurring generation; a failed poll category is logged while other categories continue. Jobs have unique idempotency keys, `run_at`, bounded attempts, status, lease token and expiry. SQL claim functions use row locking and leases so a competing worker cannot claim the same live lease. Finish/fail calls require the claim token. Expired leases can be reclaimed; failure paths defer or terminate after the attempt limit. Engagement processing renews its longer lease every 30 seconds and aborts AI work if renewal fails (`engagement/process-dispatch.ts`). Decision application rechecks source message and conversation version after AI work. Stale outbound reservations are swept by `sweep_stale_outbound_reservations`; uncertain submissions are excluded from blind retry.

These are implemented safeguards, not measured guarantees under multiple hosted workers or high contention. Embedded PostgreSQL tests and mocked clients cover logic, but do not establish production throughput or crash recovery timing. Process-local API actor rate limits also do not coordinate across replicas.

## AI engagement, knowledge and leads

An inbound message can enqueue engagement work through `app_private.enqueue_inbound_engagement`. `engagement/service.ts` gathers conversation, effective memory and verified article context (`ai/context.ts`, `knowledge/repository.ts`). Gemini classification precedes optional memory extraction and draft generation (`ai/service.ts`); provider attempts and the engagement pipeline have configured deadlines. Retrieval uses bounded recent context and at most 100 recent verified article candidates, returning at most four. English, Hindi and Hinglish cues can resolve references and comparisons, but history and memory are retrieval hints rather than business facts. Customer text is untrusted. Structured output is Zod-validated; selected article IDs and versions, inline citations, numeric claims, URLs, language and unsupported action promises receive bounded checks and, where eligible, one correction attempt. Citation membership cannot prove semantic entailment of every sentence. Failed validation or insufficient knowledge can produce a human handoff. Automated responses are identified as such. AI proposes actions but does not authorize sending: SQL policy and current-state checks still decide whether a reply or follow-up is reserved. Human takeover suspends autonomous conversation replies, and handoff records preserve a summary and assignment lifecycle. Staff AI analysis routes provide advisory output; copying a draft into the Inbox composer is an explicit user action.

Customer memories retain source inbound messages, customer/conversation provenance, polarity, expiry and supersession. The resolver selects current evidence; a later budget can supersede an earlier one. Autonomous recall requires a bounded deterministic rendering that agrees with the database at enqueue and reservation. Unknown intervening statements, conflicting evidence or unsupported wording fall back to clarification or staff review. The tester reports a live budget progression of INR 600 to INR 1200 to INR 700 and a WhatsApp response with INR 700; Phase 15B did not inspect those hosted rows or receipts.

Lead automation uses conservative, explicit purchase evidence and a transactional source-linked gate (`app_private.record_engagement_lead`, with the latest recorder in `20261222000200_purchase_confirmation_evidence.sql`). A qualifying decision can link an existing active lead or create a new one; the active-lead guard prevents duplicate active leads for a customer. New confirmation evidence can be appended to an existing lead without changing staff-owned stage, assignment or intent. Actual sales-assistance requests enter a persisted `HUMAN_REQUEST` handoff; no autonomous post-handoff acknowledgement is authorized. Follow-ups can link to the oldest eligible active lead or a newly source-linked lead (`20261217000400_engagement_follow_up_lead.sql`); a follow-up request alone does not create a lead. Manual create/change RPCs and activity records manage stage, assignment and conversion (`20261213000500_conversations_crm.sql`). AI qualification does not automatically mark a lead converted or lost. The source-linked heuristic has known wording limits and does not replace human sales judgment.

Follow-up scheduling requires an affirmative contact request and an unambiguous future time in the same latest-message clause. The deterministic English/Hindi/Hinglish parser uses the inbound ingestion timestamp and effective timezone; extracted AI times alone cannot authorize scheduling. The decision RPC persists the task and linked job only after policy and approved utility-template checks. At due time, the worker rechecks eligibility and reserves a message; provider acceptance and later receipt status remain separate from task state. The tester reports receiving one scheduled WhatsApp follow-up on time and successful relative scheduling. The final refund-question false-positive fix was reproduced and verified locally but has no documented hosted retest.

## Campaign scheduling and communication policy

One-time campaigns select a segment and approved stored template, schedule work and snapshot recipient membership; dispatch re-evaluates each recipient. Recurring configurations store local timezone/time, daily ceiling and next run; `generate_due_recurring_campaign` makes an occurrence with run evidence and up to its configured eligible audience. Structured memory parameters are resolved at dispatch, so a preview is not a promise that future content or eligibility will remain the same (`campaigns/repository.ts`, `campaigns/dispatch.ts`, `20261216000800_recurring_campaigns.sql`). Campaign preview reports current eligibility and bounded per-customer reasons, while historical recipient outcomes use persisted send and receipt evidence. Daily target is a ceiling, not a delivery guarantee.

```mermaid
sequenceDiagram
  participant S as Admin
  participant A as API
  participant D as PostgreSQL
  participant W as Worker
  participant M as Meta
  S->>A: Preview and schedule approved-template campaign
  A->>D: Snapshot segment recipients and enqueue jobs
  W->>D: Claim due campaign job with lease
  W->>D: Recheck consent, template, account, limits and reserve message
  alt Eligible reservation
    W->>M: Submit template to allowlisted recipient
    W->>D: Record accepted, rejected or uncertain submission
    M-->>A: Later signed delivery/status webhook
    A->>D: Deduplicate receipt and update message state
  else Ineligible or deferred
    W->>D: Record reason and next state
  end
```

Proactive reservations require effective consent, no applicable opt-out/marketing restriction, compatible mock/live customer status, approved template, account/phone identity, schedule window, cooldown, customer frequency and global daily capacity. Missing consent is ineligible. Reactive source-linked support uses separate rolling minute/hour reservation limits rather than proactive cooldown accounting (`20261217000100_reactive_reply_burst_policy.sql`, `20261217000500_proactive_purpose_and_campaign_preview.sql`). Outside the WhatsApp service window, applicable outbound messages require an approved template. Settings exposes admin versioned policy updates with audit (`20261216001100_policy_settings_admin.sql`); changing a setting does not retroactively revoke an already submitted request. See `docs/communication-policy.md` for exact reasons and defaults.

## Access, diagnostics and audit

Supabase Auth issues frontend sessions. Express verifies bearer tokens with `getUser`, loads the active `staff_profiles` row, then applies agent/admin route guards (`auth/middleware.ts`, `auth/staff.ts`). Admin-only operations include policy settings, template sync, analytics/operations and uncertain reconciliation; feature routes specify their own role requirements. RLS permits authenticated staff to read their own active profile, while application CRM access goes through server-side authorized routes. The server's secret/service credential bypasses RLS, so route guards, input validation and narrow return shapes are essential. Zod schemas validate HTTP, webhook and configuration boundaries. Secrets, raw messages and personal details must stay out of logs and source control. The 2026-12-18 migration restores a specific service-role staff lookup grant needed by `/staff`.

`analytics_report` provides bounded period/scope aggregates (mock or live, Asia/Kolkata calendar boundaries); it mixes event-time measures and current snapshots intentionally. `get_operational_status` returns bounded queue totals, expired leases, uncertain sends and recurring-run evidence. Jobs carry sanitized `last_error_code`; campaign recipients, decisions, message outcomes, handoffs, lead activities, policy audit and reconciliations form the durable diagnostic trail. Logs use stable codes rather than raw customer content. Human response latency and period-specific follow-up attempt counts are currently unavailable from dependable persisted evidence; the UI displays N/A. See `docs/analytics-api.md`, `docs/kpi-data-sources.md` and `docs/operations.md` for metric definitions.

## Decisions, limitations and commercial migration

| Decision | Rationale and trade-off |
| --- | --- |
| Modular Express API plus separate PostgreSQL worker | Shares validation/repositories while keeping polling off HTTP requests. A single database becomes the coordination point; no independent queue throughput claim is established. |
| SQL transaction/RPC policy and reservations | Serializes customer-level decisions and preserves idempotent evidence. Business rules span versioned SQL and TypeScript, so migration ordering and paired regression tests matter. |
| Mock and restricted live modes | Allows demonstrations without arbitrary live recipients. Restricted success does not establish unrestricted production compliance or capacity. |
| Explicit uncertain-send reconciliation | Avoids duplicate contact after ambiguous provider outcomes. An operator must investigate; delivery may remain unresolved. |
| Verified article grounding and deterministic send policy | Keeps generated text out of authorization. Missing facts trigger fallback/handoff and limit automation coverage. |

Known gaps include no demonstrated 450–500-recipient daily throughput or multi-instance contention result; process-local API limits; no automatic recovery of ambiguous Meta acceptance; some analytics without sufficient evidence; and no independently reviewed receipt for the tester-reported live follow-up. Hosted auth, CORS, messaging and campaign flows have earlier restricted manual evidence recorded in `CONTEXT.md`. The current hosted migration ledger and deployed artifact parity remain unverified. Older phase-specific docs contain historical “future” language (notably `docs/database.md` and `docs/PHASE_11A_DEPLOYMENT_READINESS.md`); read their phase scope before treating them as current architecture.

For a paid client deployment, first provision the client's own Meta Business Account, verified business phone, app/webhook configuration, access token and approved templates. Set the corresponding server-side account and phone IDs, token, webhook secret/verify token, authorized recipients and sending flags; update the frontend's public API/Auth build settings and Supabase Auth/CORS origins for client domains. Apply all versioned migrations to an isolated client Supabase project, provision active staff roles, and validate RLS/grants. Reconcile template language/components and existing campaign references before enabling live scheduling. Obtain customer authorization and evidenced consent, confirm Meta template categories, service windows and applicable limits, then run a restricted end-to-end verification of inbound, receipts, manual and automated sends, follow-ups and reconciliation. Capacity, deliverability, compliance and recovery should be tested against the client's actual account and traffic before promising a 450–500 daily outreach target.
