# Phase 7 engagement

## Phase 10D.1 follow-up scheduling and lead linkage

The worker supplies a trusted server timestamp and the customer's effective contact timezone (structured customer preference, otherwise the persisted business default) to extraction. Deterministic parsing handles `in/after N minutes`, hours or days, `tomorrow at H AM/PM`, and `next <weekday> at H AM/PM`. The resolved instant must be more than one minute and less than 90 days ahead. Explicit date/time/timezone requests can be interpreted by AI, but the resulting offset-bearing ISO timestamp is independently checked. Vague or invalid times request clarification; no time is invented. A scheduled due time is not a delivery promise: contact hours, cooldown and caps may defer the job.

Migration `20261217000400_engagement_follow_up_lead.sql` links an automated follow-up to the oldest eligible active lead of the same customer. If source-linked purchase evidence creates a lead later in the same decision transaction, the follow-up is linked to that lead. A follow-up alone never creates a lead. Existing source, decision, job and dispatch guards remain in force.

## Phase 7.5G autonomous replies

`ENGAGEMENT_AUTO_PROCESS_ENABLED` controls new inbound decision jobs. `ENGAGEMENT_AUTO_REPLY_ENABLED` independently controls autonomous reply creation and dispatch and defaults to `false`. Pending reply jobs stay queued while disabled; decisions made while disabled remain staff-reviewed drafts. Live mode also requires existing live engagement and WhatsApp send controls. The worker sends only source-linked verified answers with unchanged citations, narrowly recognized greetings, or a fixed follow-up time clarification. Low-confidence classifications hand off to staff when autonomous replies are enabled. The database rechecks consent, active mock/live customer, automation ownership, newer inbound or staff reply, service window, knowledge versions, repeated replies, and operational capacity before reservation. Unsafe or unsupported enquiries retain handoff or staff-review behavior. AI does not authorize sends. The exact reserved reply is captured in an immutable snapshot with AI origin and decision attribution. Migration: `20261216000700_autonomous_engagement_leads.sql`.

Apply `20261213000700_intelligent_engagement.sql` after the Phase 6 migration. Start the API and the separate worker. Gemini remains optional for the application overall, but the engagement processing and memory refresh endpoints require `GEMINI_API_KEY` and `GEMINI_MODEL`.

## Configuration

- `ENGAGEMENT_FOLLOW_UP_TEMPLATE_ID`: ID of an approved utility template in the configured WhatsApp business account. The worker supports zero or one body parameter. A single parameter receives a short customer-specific requirement, interest, or commitment; when none is explicit, it receives `your enquiry`. Templates with unsupported parameters are skipped with `TEMPLATE_PARAMETERS`.
- `ENGAGEMENT_CUSTOMER_DAILY_CAP`: recent outbound count considered by the advisory next-best-action engine, default 3. Phase 7.5C uses database settings for dispatch eligibility.
- `CAMPAIGN_CUSTOMER_COOLDOWN_HOURS` and `CAMPAIGN_DAILY_SEND_LIMIT`: retained configuration inputs for earlier phases. Phase 7.5C dispatch uses the shared database settings; see [communication policy](communication-policy.md).
- `ENGAGEMENT_LIVE_SEND_ENABLED`: additional Phase 7 live-engagement gate, default `false`. Live mode also requires the existing WhatsApp live-send configuration and explicit real-customer authorization. Mock mode sends only to test customers.

## Staff API

All routes require an active admin or agent bearer token.

- `POST /api/v1/engagement/conversations/:id/process` with `{}` interprets the latest inbound message, applies deterministic policy, persists one decision per source message, and may create a handoff or scheduled follow-up. `reply` and `clarify` decisions are drafts for staff review; they do not send WhatsApp messages. Staff use the existing manual reply endpoint to send approved text.
- `POST /api/v1/engagement/conversations/:id/memory/refresh` with `{}` stores explicit extracted items and a cited conversation summary.
- `GET /api/v1/engagement/conversations/:id/decisions` lists recent actions and reason codes.
- `GET /api/v1/engagement/customers/:id/memories` lists structured memories and source message IDs.
- Campaign create/update accepts optional `relevanceTopic`, such as `"chairs"`. A campaign with a topic suppresses recipients without a matching recorded interest. Preview and dry-run include `engagementSuppressedNow` and adjusted `eligibleNow` counts. A campaign without a topic follows its existing segment rules.

## Decision and dispatch behavior

The engine first checks conversation status, human takeover, customer mode and status, effective consent, opt-out, unresolved complaint, explicit human request, complaint text, sensitive text, and unsupported messages. It then interprets explicit memories and requested times through Gemini. It ignores Gemini confidence as a probability. Grounded factual drafts require verified-article citations; absent or conflicting information moves to human review. AI failure also moves to human review. A version check and latest-message check prevent a stale interpretation from changing conversation state. Decision reasons are stored as codes; raw messages are not logged.

Phase 7.5A uses the same deterministic classifier as signed webhook intake. Global opt-out text yields no engagement action, marketing-only opt-out text yields no promotional action, and an ambiguous communication restriction requests human review. The persisted global consent state is rechecked by `apply_engagement_decision` and follow-up reservation; marketing restrictions are visible in the engagement snapshot but do not block otherwise permitted utility support. A later ordinary product enquiry does not restore consent or clear a marketing restriction.

## Phase 7.5B automatic inbound processing

Apply `20261216000200_automatic_inbound_engagement.sql` after Phase 7.5A. `ENGAGEMENT_AUTO_PROCESS_ENABLED=false` by default. Set it to `true` on the worker only after configuring `GEMINI_API_KEY` and `GEMINI_MODEL`. The flag controls **new job creation during webhook completion**, not execution: already queued jobs continue to run when the worker has Gemini configuration. Disabling the flag leaves existing jobs intact; re-enabling it does not backfill historical messages. The staff process endpoint remains available in either mode.

After a signature-verified inbound event enters the existing webhook queue, `complete_whatsapp_job_with_engagement` persists the new message. Phase 7.5A restriction triggers run in the same transaction. An inbound insert then creates one `engagement_process` job with a unique source-message key and customer/conversation foreign key. Replayed provider messages insert nothing and create no new job. Status updates and outbound inserts do not create engagement jobs. Unsupported inbound formats are persisted and sent through the existing unsupported-message handoff policy.

The worker rotates webhook, engagement, campaign, and follow-up polling. Engagement jobs use a 180-second lease, a 30-second renewal interval, up to five attempts, and bounded retry backoff. Expired leases can be reclaimed; stale lease tokens cannot renew, complete, or apply a decision. Before Gemini work, the worker checks the latest inbound and whether a decision already exists. A newly inserted inbound cancels older queued jobs; an older running job is cancelled on its next preparation or prevented from applying by the existing conversation-version/latest-inbound check. The newest job remains queued for processing. A manual process request that wins the race is recognized as an existing decision. A crash after applying a decision is recognized on the next job preparation without another AI call.

The worker calls the existing engagement service with a job-bound internal execution context. It does not impersonate staff or bypass the public API. Policy gating runs before AI; memory extraction, drafts, follow-up scheduling, and handoff retain existing behaviour. Reply and clarification results remain drafts and do not dispatch text. Existing follow-up dispatch independently rechecks consent and other send policy. Failures that leave no decision retry up to the attempt limit; an already applied AI-unavailable handoff is terminal for the source. Logs contain event IDs or redacted operational codes, not customer text or prompts.

The embedded database tests cover transactional job creation, webhook replay, leases, supersession, decision recovery, and retry exhaustion. They do not establish hosted Supabase behaviour or true multi-connection contention. The worker needs Gemini configuration to drain queued engagement jobs; if it is removed, jobs remain queued until the configured worker resumes. No automatic outbound reply sending is part of this phase.

Phase 7.5C applies the shared communication policy at follow-up dispatch. Contact hours, cooldown, customer frequency, and capacity can defer a due job without changing its original due time. Permanent restrictions skip it with a reason code. Existing automatic inbound processing and staff-reviewed drafts remain unchanged.

Only an explicit, unambiguous future customer time can schedule an automated follow-up. The database requires an approved utility template, creates a unique follow-up job, and records the source message. A new inbound message cancels pending engagement follow-ups. At dispatch, the worker rechecks consent, test/live eligibility, conversation takeover, open handoffs, template status, newer inbound messages, cooldown, and the shared daily cap. It reserves a unique outbound message before calling Meta. Leases, bounded exponential retry, and permanent failure state cover preparation errors. A timeout, connection failure, rate limit, or server error after submission is marked `UNCERTAIN` and never automatically resubmitted. Staff should reconcile it against provider status webhooks.

Customer memory stores interests, preferences, requirements, budgets, commitments, requested times, interactions, and summaries with source message references. Response generation receives at most five memory items relevant to the latest question, eight recent messages, and four verified articles. No AI output directly writes to the database or sends WhatsApp; the deterministic service and SQL functions own those actions.

## Verification

Run `npm run test:phase7` at the repository root. Run `npm run typecheck`, `npm run lint`, `npm test`, and `npm run build` in `backend`. These tests use disposable embedded PostgreSQL and mocked Gemini and WhatsApp clients. No real customer contact occurs.
# Phase 7.5D effective customer memory

New structured memories store a normalized subject, explicit value, polarity, inbound source, and authoritative source-message time. A per-customer transactional resolver serializes writes and leaves earlier evidence in place with supersession links. A newer explicit budget or language preference replaces the prior value for the same subject. Independent product subjects coexist. Negative product interest supersedes positive interest for that product, and a later explicit positive statement can reverse it. Withdrawn requirements and cancelled commitments resolve without appearing in active context. Different values attributed to the same message are treated as unresolved. Source chronology prevents delayed refreshes or older jobs from restoring outdated preferences. Exact duplicate source/value/polarity extraction returns the existing row.

Unstructured historical memories from earlier phases remain readable in memory history but are resolved by the migration and do not become verified current interests. A future refresh can create new structured evidence from recent inbound messages; it does not bulk backfill old messages. Current context excludes resolved, superseded, and expired rows and includes source IDs and polarity. Staff-configured contact days, hours, timezone, consent, and marketing restrictions remain authoritative; AI memory never updates them. An expressed contact preference is retained as source-linked evidence for staff confirmation.

The memory inspection response retains its existing fields and additionally exposes nullable `subject`, `polarity`, and `superseded_by`. Historical rows have null structured fields.
# Phase 7.5E follow-up evidence

An automated follow-up reservation now links its outbound message to the follow-up and, when present, its engagement decision. Its utility template definition, resolved context parameter, and rendered content are stored in the immutable snapshot in the reservation transaction. This does not dispatch autonomous replies or create leads.

## Gemini transient recovery (Phase 10C)

`GEMINI_TIMEOUT_MS` defaults to 30,000 ms per attempt. The shared client permits three total attempts per AI operation, capped at 90,000 ms, and disables SDK retries. For eligible transient errors it uses exponential backoff with jitter and honors valid `Retry-After` delay-seconds or HTTP-date values when the provider exposes them. A delay beyond the remaining deadline is not attempted. WhatsApp dispatch never uses AI retries.

`ENGAGEMENT_AI_PIPELINE_TIMEOUT_MS` defaults to 120,000 ms (validated 30,000–150,000). It begins before the initial engagement snapshot. Classification runs first. Optional extraction is skipped when less than 45 seconds remain and otherwise gets at most 10 seconds; follow-up extraction gets at most 20 seconds. Drafting receives the remaining budget. Handoff summary and optional lead qualification use only remaining time. When essential AI work expires, the service records a human handoff instead of a reply. Database safety writes can finish after the AI deadline.

Engagement jobs retain a renewable 180-second lease with 30-second renewal. Failed renewal aborts in-flight AI and prevents decision application. Before applying, the service checks the latest inbound, consent, takeover mode, conversation/customer state, and version again. The database transaction still checks lease, source, version, consent, and takeover. Autonomous dispatch rechecks these policies, verified citations, and the unique reservation key before sending. Optional extraction failure retains existing memory and does not block a grounded reply.
# Phase 10C lead and handoff diagnostics

The affirmative phrase “I would like to purchase…” is purchase evidence. Conditional “would buy” remains excluded. Migration `20261217000300_affirmative_purchase_would_like.sql` must be applied after `20261217000200_purchase_lead_evidence.sql`. The worker must run a new build for the TypeScript correction. The read-only live check is a new customer purchase inquiry after deployment, followed by inspection of its decision, `engagement_lead_outcome` log, source-linked lead or activity, and outbound status. Do not replay an older inbound message.

Explicit affirmative purchase or subscription wording in the latest inbound message can signal a lead even when optional memory extraction fails. Negative, conditional, hypothetical, or ambiguous wording is excluded, and the database independently verifies the source message before reusing or creating an active lead. Handoff does not prevent this CRM evidence. Qualification remains advisory; no conversion or payment confirmation is automated. Deploy `20261217000200_purchase_lead_evidence.sql` before relying on purchasing or subscription wording in live lead creation.

`KNOWLEDGE_UNAVAILABLE` decisions include an internal detail reason: `NO_RELEVANT_VERIFIED_KNOWLEDGE`, `PROVIDER_GENERATED_HANDOFF`, `INSUFFICIENT_CITED_EVIDENCE`, or `CONFLICTING_VERIFIED_KNOWLEDGE`. These preserve the human handoff and do not relax factual citation requirements.
