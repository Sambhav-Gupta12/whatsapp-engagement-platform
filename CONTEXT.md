Phase 11 is complete for restricted recruiter demonstration scope. The Vercel frontend, separate Northflank API and persistent worker, Supabase PostgreSQL/Auth, Meta WhatsApp Cloud API and Gemini were manually verified for hosted auth/CORS/SPA/database reads, restricted inbound/outbound messaging, autonomous replies with high purchase intent and lead creation, and one-time/recurring campaign delivery. The hosted migration ledger matches all 25 repository migrations. Live automated follow-up delivery awaits Meta utility-template approval; production-scale readiness is not established. Phase 12A aligns documentation with the implemented system and separates automated local checks from manual hosted evidence. Phase 12B adds the source-traced system architecture in docs/TECHNICAL_ARCHITECTURE.md; it makes no application or deployment change.

Inbox staff selector diagnosis (2026-12-18): the live server exposes /api/v1/staff, but the configured server credential receives PostgreSQL 42501 when selecting public.staff_profiles. The foundation migration revoked service_role table privileges. A forward grant-select migration is prepared; hosted application is pending. Inbox filter controls were compacted and top-aligned after screenshot review. No customer data or provider behavior changed.

Phase 10E.3B resolves customer and staff names in CRM views. Authenticated lead evidence reads expose source messages, engagement decisions and activity; follow-up execution reads expose persisted jobs and WhatsApp receipts. Task completion is presented separately from delivery. Live automated follow-up verification and authenticated visual review remain pending. No SQL migration or hosted mutation was made.

Phase 10E.3B now resolves customer and staff names in CRM lists and lead detail. Authenticated lead evidence reads expose source messages, engagement decisions, and activity; follow-up execution reads expose persisted jobs and WhatsApp message receipts. CRM task completion is presented separately from delivery. Live automated follow-up verification and authenticated visual review remain pending. No SQL migration or hosted mutation was made.

Phase 10E.3B adds an authenticated active-staff lookup and reusable paged customer, staff, and lead selectors. Segment options use the existing bounded segment list. Inbox assignment and CRM forms keep UUIDs internal. Customer import and preferences have structured presentation. No SQL migration or hosted mutation was made. Lead and follow-up evidence remains limited by current list contracts.

Phase 10E.3 business workflow work has started in the frontend. Inbox history scrolls independently while the manual composer stays in the panel. AI assistance uses structured presentation and an explicit copy-to-composer action. Campaign scheduling calculates a browser-local minimum, and stored template components have a readable preview. The broader workflow remains incomplete. No SQL migration or hosted mutation was made.

Phase 10E.2 introduces an explicit scalar campaign recipient message contract, selectable bounded campaign reporting period, mode-aware analytics evidence scope, and visible-tab Inbox polling. No SQL migration or hosted mutation is required. Hosted recipient endpoint verification remains unavailable without a staff access token.

# Project context

Phase 10 frontend is finalized and approved. The remaining roadmap is Phase 11A pre-deployment readiness; 11B separate API and persistent worker deployment; 11C frontend deployment; 11D deployed integration verification; and Phase 12 documentation and recruiter submission. Phase 11A is limited to local verification and readiness review. Live automated follow-up verification remains postponed pending Meta utility template approval and is not verified.

Dashboard data audit (2026-12-18): overview counts use the Phase 8 analytics RPC with explicit mock/live scope and Asia/Kolkata calendar boundaries. The message event counts include all outbound origins while targeted customers count campaign recipients; the Dashboard panel now labels this population accurately. Failed background jobs use the existing admin Operations status totals. No SQL or hosted data was changed; hosted row-level verification was unavailable from the configured local credentials.

Phase 10D.2 adds a pending forward SQL correction for proactive customer accounting and bounded campaign eligibility details. Trusted reactive support does not consume proactive customer cooldown or frequency; null legacy purposes count conservatively. Preview exposes up to 100 recipient decisions with customer timezone and keeps full-segment counts. Hosted migration remains unapplied.

Phase 10D.2 adds a worker-side account and phone identity check before campaign, automated follow-up, and autonomous reply provider calls. Campaign reservations also verify their persisted campaign account and phone against the linked template and conversation. Mismatches finalize with `DISPATCH_ACCOUNT_MISMATCH` without provider acceptance or automatic retry. Recurring generation's existing current-account template check remains authoritative; no migration or hosted change is required. Restricted live verification remains pending.

Phase 10D.1 resolves common relative and calendar follow-up requests using a trusted server timestamp and the customer's effective persisted timezone; AI receives the same timing context and its offset-bearing output is independently horizon-checked. A forward migration associates automated follow-ups with the oldest eligible active customer lead or a source-linked lead created later in the same engagement decision transaction. No follow-up request alone creates a lead. Hosted migration and restricted live verification remain pending.

Phase 10C essential AI outage correction evaluates explicit purchase evidence at the engagement decision boundary when classification fails. Eligible human handoff decisions pass that evidence to the existing transactional, source-linked lead gate; the SQL migration already present for affirmative `would like to purchase` remains sufficient. Essential AI failure skips optional handoff summarization so lead persistence is not delayed by a second provider outage. Provider errors retain their sanitized category and HTTP status in engagement diagnostics. No hosted change or historical replay was performed.

Phase 10C final purchase-lead correction traced a live accepted verified reply whose inbound wording used an affirmative `would like to purchase` construction. The TypeScript detector rejected that construction through a broad `would` disqualifier; migration 20261217000200 used the same broad SQL exclusion. The new forward migration `20261217000300_affirmative_purchase_would_like.sql` narrows that SQL exclusion, and TypeScript now distinguishes `would like to` from conditional `would`. Engagement logs only sanitized detected/outcome codes after decision application. The hosted function body and running worker artifact could not be inspected through available read-only access; restart/deploy the worker and apply the migration before a new live verification turn. Historical decisions are not replayed.

Phase 10C lead reliability now derives conservative purchase evidence from the latest inbound message when optional extraction yields no qualifying interest, while contradictory or uncertain wording blocks the signal. The existing decision RPC and source-linked SQL gate still control idempotent lead creation, including on knowledge handoff. A forward migration admits explicit purchasing and subscription wording in SQL; hosted deployment is pending. Knowledge handoffs carry a second internal reason for missing relevant articles, provider handoff, or insufficient citations. Gemini HTTP 400 is logged as non-retryable `invalid_request` with only allowlisted structured diagnostics.

Phase 10C structured output reliability permits a grounded reply to repeat a number stated in the latest inbound customer message, such as a budget, while business claims still require verified article citations. One sanitized corrective reply generation fits within the existing provider attempt and AI deadline budgets; repeated validation failure hands off. Validation diagnostics record only safe codes and field paths. The exact invalid field in the supplied live logs is unavailable because draft content was intentionally not logged.

Phase 10C reactive policy correction removes proactive engagement planning caps and cooldowns from source-linked replies, including ordinary grounded answers and greetings. A forward-only migration replaces the one-per-conversation-per-hour autonomous gate with customer-serialized, configurable rolling minute/hour reservation limits (defaults 5/30), while retaining source uniqueness and unified dispatch safeguards. The reactive limits are validated worker environment settings; the admin communication policy row and frontend remain unchanged.

Phase 10C Gemini reliability hardening now bounds sequential engagement AI work with `ENGAGEMENT_AI_PIPELINE_TIMEOUT_MS` (default 120 seconds), while shared Gemini attempts retain a 30-second default timeout and 90-second per-operation ceiling. Classification precedes optional extraction; the latter is skipped or capped when it would consume drafting time. Valid provider Retry-After values are honored only within the retry and deadline budget. Lease renewal failure aborts AI, and decision application rechecks current state; database reservation remains the final autonomous dispatch policy gate. No migration is required.

The application shell reads an authenticated, no-store messaging mode summary from the backend. It displays Mock / Demo, Restricted Live Test, or Production Live based on backend startup configuration, without exposing credentials or recipient lists. Manual Inbox replies are sent synchronously by the API; the worker is irrelevant to this dispatch. Message `status=queued` can coexist with `submission_outcome=uncertain`, so the Inbox uses the submission outcome for its uncertainty warning.

Phase 10C adds backend-only restricted live testing with validated E.164 recipient allowlisting at the Graph send boundary. The worker compares each prepared outbound reservation's persisted send mode with its configured provider mode before execution; incompatible reservations finish with a sanitized failure code. Inbound webhook and receipt processing remain independent. No migration is required.

Phase 10 inbox retrieval investigation found that the backend message-history PostgREST query embedded `staff_profiles`, which the backend key cannot select (`42501`). The unused embedding was removed; hosted read-only checks confirmed history, conversation detail, customer context and a recent inbound service window. Consent for that customer remains unknown, so manual sending is still gated. No migration or hosted write was needed.

Phase 9 Part 3 now has frontend analytics, knowledge, operations, and settings routes. Phase 9C added admin-only persisted communication-policy GET/PUT contracts with optimistic versioning and audit via migration `20261216001100_policy_settings_admin.sql`; the Settings form uses them. Operations now renders the bounded job payload as summaries and a structured table. Deployment flags remain unavailable in the browser. Knowledge mutations use article versions; uncertain dispatch reconciliation requires operator evidence and never retries. Feature routes and the dashboard chart load lazily; a startup bundle warning remains. No Phase 10 work was started.

## Objective

Build an internship evaluation project for AI-powered WhatsApp customer engagement and lead management. Support outreach to 200â€“250 eligible targeted customers per day, inbound queries, contextual replies, follow-ups, CRM operations, and KPI reporting.

## Stack and architecture

- Frontend uses React, Vite, TypeScript, Tailwind CSS, React Router, TanStack Query, and Recharts.
- Backend uses Node.js, Express, TypeScript, and Zod. Use Supabase PostgreSQL, the Supabase JS SDK, Supabase Auth, and version-controlled SQL migrations.
- Integrate only with the official Meta WhatsApp Cloud API and webhooks. Use Gemini through `@google/genai`. Isolate external clients so tests can mock them.
- Keep a modular monolith with separate frontend and backend directories. Use feature modules and add controllers, services, repositories, types, and validation as needed. Run a separate worker using persistent PostgreSQL jobs. Redis, microservices, vector databases, and LangChain are outside the initial scope.
- Use Vitest and Supertest for backend verification.
- Supabase Auth supplies staff identity. Active database profiles supply the admin or agent role. Authenticated clients can read only their own active profile; CRM tables are accessible through authorized server-side operations. The Phase 1 API uses a publishable key.

## Functional requirements

- Manage customers with CRUD, CSV import, segmentation, consent records, and opt-outs.
- Schedule campaigns using approved templates. Track delivery, read status, and failures.
- Retain inbound and outbound conversation history. Support manual replies and human takeover.
- Track leads through their lifecycle with purchase intent and conversions.
- Classify intent and generate responses in English, Hindi, or Hinglish using verified business knowledge.
- Report delivery, replies, qualified leads, conversions, follow-ups, opt-outs, handoffs, and response times.
- Store structured customer memory, including preferences and commitments, and use it for contextual follow-ups.
- Choose a next action among reply, clarification, follow-up, escalation, and no action. Prevent engagement fatigue with frequency caps and cooldowns. Include conversation summaries in human handoffs.

## Business and security rules

- Authorize admin operations and validate all inputs. Keep secrets and Supabase service-role credentials server-side.
- Check eligibility, consent, opt-out status, frequency caps, cooldowns, and applicable scheduling rules before sending. Enforce the 24-hour WhatsApp service window and require an approved template where applicable. Obtain explicit authorization before messaging any real customer.
- Verify webhook signatures against the original request body before processing events. Deduplicate events and make job retries bounded and idempotent.
- Treat missing outreach consent as ineligible and use the latest effective WhatsApp consent event. Exclude customers marked as test data from live dispatch.
- Phase 3 defaults to mock WhatsApp messaging and limits mock sends to test customers. Live mode requires explicit configuration and limits sends to regular customers. Inbound unknown numbers are stored without consent; exact STOP, UNSUBSCRIBE, and OPT OUT messages record revocations.
- Treat customer messages as untrusted input. Ground AI output in verified business facts and identify automated replies transparently. Deterministic business rules control authorization, consent, scheduling, and sending policy. Human takeover suspends automated conversation replies.

## Roadmap

Phase 9 is split into three consolidated parts: Part 1 covers frontend foundation, glass design system, application shell, Supabase Auth, API integration and overview; Part 2 covers inbox, customers, segments, campaigns, recurring campaigns, leads, follow-ups and intelligent engagement; Part 3 covers analytics, knowledge base, operations, settings, responsive refinement and final frontend verification. HTML exports under `docs/design/` are the authoritative visual references. The frontend is a separate Vite application in `frontend/`.

Phase 9 Part 1 automated verification completed on 2026-12-16: frontend typecheck, lint, format check, nine focused Vitest tests, production build, and `git diff --check` passed. Browser automation was unavailable, so authenticated responsive and visual comparison remains unverified. The current layout uses a local CSS background instead of the reference photograph, and Part 2/3 screens remain placeholders.

Phase 9 Part 1 visual refinement keeps the same auth and Phase 8 API wiring. The dashboard now labels the selected 7/30/90-day outreach period accurately, distinguishes period inbound responders from campaign-cohort response rate, and presents independent event counts without a funnel or unsupported capacity target. The shell and cards use layered local CSS glass styling derived from the Stitch export and 21st.dev template; no external photograph was added. Hosted historical campaign acceptance data remains uninspected, so its zero accepted count is not diagnosed as a backend defect.

Phase 9 Part 2 adds the core engagement frontend routes for inbox, customers, segments, campaigns, recurring campaigns, leads, and follow-ups, with advisory AI tools in conversation and lead views. One confirmed integration gap required an admin-only stored-template read endpoint: provider template IDs from the existing sync route do not identify the local UUIDs required by campaign mutations. Campaign forms use the stored local IDs. The backend worker and policy remain authoritative; no hosted data, live send, deployment, or Phase 9 Part 3 screen is involved. Segment audience counts and recurring current eligibility/capacity are not supplied by the current endpoints and remain unavailable in Part 2.

0. Project foundation
1. Database and authentication
2. Customer management
3. WhatsApp and webhooks
4. Campaigns and scheduling
5. Conversations and CRM
6. Gemini
7. Memory, follow-ups, next-best-action, and handoff
8. Analytics
9. Frontend
10. Testing, security, and deployment

## Assumptions and open requirements

- Phase 8 analytics uses bounded, service-role-only PostgreSQL aggregation with admin-only API access. Reporting defaults to seven Asia/Kolkata calendar days in mock scope; outbound live/mock evidence requires explicit `send_mode`. The API guide documents cohort denominators, current snapshots, and unavailable historical eligibility/capacity. Phase 9 frontend remains next.

- Revised Phase 7.5 plan: completed Aâ€“E retain their identifiers. Consolidated Part 1 completed F (dispatch outcomes), G (safe autonomous replies), and H (lead automation). Consolidated Part 2 completed I (recurring outreach), J (operational reliability and security), and K (automated integration). F records uncertain reservations without automatic resend; G is independently controlled by a default-off flag and verifies source and knowledge at reservation; H uses explicit purchase evidence without automatic conversion or loss.
- Phase 7.5I/J/K completes the consolidated backend hardening plan: admin-configured daily recurring campaigns select up to 500 eligible recipients by default with local-time schedules, fair recent-contact ordering, and structured-memory parameters resolved at dispatch. The existing round-robin worker now tolerates a failed poll category, exposes bounded admin-only queue status, and applies process-local actor limits to expensive and outbound APIs. Embedded and mocked cross-module tests cover the final backend workflow. Phase 8 KPI analytics remains deferred; `docs/kpi-data-sources.md` maps its authoritative evidence.

- The daily customer volume is a planning target, subject to eligibility and approved sending limits.
- Phase 4 campaign dispatch uses a configurable global outbound reservation cap per UTC day (default 1000) and a configurable per-customer cooldown (default 24 hours). A scheduled static segment is snapshotted; consent and other eligibility rules are rechecked when each job is reserved. Uncertain Meta send outcomes require reconciliation and are not automatically retried.
- Phase 5 conversation and CRM updates use optimistic versions, assignment checks, and deterministic lead transitions. Inbound messages update unread state and reopen closed conversations. Human takeover blocks automated outbound reservations. Follow-ups are scheduled CRM tasks without automatic messaging in this phase.
- Phase 6 Gemini analysis is staff-triggered and advisory. Only admin-verified business articles enter response context, factual drafts require citations, and generated text is labelled as automated and requires human review. AI has no database-write or WhatsApp-send capability; deterministic services retain all policy decisions.
- Phase 7 processes the latest inbound message through a deterministic engagement service with Gemini as an interpreter. Decisions and source-backed memories are persisted. Handoffs switch the conversation to human mode. Reply and clarification decisions remain staff-reviewed drafts. Explicit customer-requested follow-ups use approved utility templates and PostgreSQL jobs; the worker rechecks policy at reservation and never resends an uncertain outcome. Campaigns can optionally require a matching customer interest through `relevanceTopic`. Live engagement has a separate enable flag, and mock mode remains restricted to test customers.
- Phase 7.5A adds deterministic English/Hindi/Hinglish communication-restriction classification at signed inbound intake. Explicit global opt-outs append source-linked consent revocations; marketing-only opt-outs and ambiguous holds persist separately until admin resolution. Database checks block marketing-template reservations and campaign dispatch, while existing global consent and service-window requirements still apply to support. This does not add automatic inbound engagement or the later unified contact policy engine.
- Phase 7.5B optionally enqueues a source-linked engagement job atomically with newly persisted webhook inbound messages after communication restrictions are applied. The existing worker claims and leases jobs, calls the existing engagement service, and relies on source/version checks to suppress stale work. The rollout flag controls new job creation only. Generated replies remain drafts; this phase adds no autonomous text dispatch.
- Phase 7.5C centralizes outbound dispatch eligibility in PostgreSQL. The database derives trusted communication purpose at message reservation, applies global consent, marketing restrictions, ownership, template/window, structured contact preferences, cooldown, customer frequency and shared daily caps, and defers campaign/follow-up jobs with stable reasons. Asia/Kolkata and contact-hour/cap defaults are in `communication_policy_settings`; the old worker environment counters no longer control dispatch. Human support remains reactive. AI replies remain drafts.
- Phase 7.5D adds source-ordered, structured customer memory with topic, polarity, current state and preserved historical evidence. Campaign relevance reads effective interests and suppresses explicit product rejection, while contact policy and staff-configured communication settings remain authoritative. AI replies remain staff-reviewed drafts.
- Phase 7.5E stores immutable reservation-time text and template snapshots, explicit sender origin, customer-scoped message and lead attribution links, and separate provider API acceptance evidence. Inbound context references take precedence over a conservative 72-hour campaign inference. Legacy template content remains unavailable. These relationships support later inbox and KPI work without adding autonomous sends or lead creation.
- Local verification uses synthetic data. Confirm the deployment target and authorization for live messaging before external rollout.
- Confirm per-operation staff permissions and assignment scope, consent evidence and retention, business timezone and send hours, cap and cooldown values, lead lifecycle and conversion definitions, and KPI reporting windows in the relevant phases.
- Confirm who owns the business knowledge, which templates are approved, and who handles escalations before activating customer-facing automation.

Inbox history rendering now treats `rendered_content` as JSONB from message snapshots, including `{text}` for text and resolved component arrays for templates. The frontend formats these snapshots for display and has an Inbox route error boundary. Backend contract and dispatch behavior are unchanged.

Phase 10E.3C refines campaign outcomes, recurring execution timestamps in configured timezones, segment filtering, operations evidence, policy conflict recovery, and knowledge verification cues. Existing APIs and SQL remain unchanged. Live follow-up verification remains postponed.

Phase 10E.4 adds focused frontend response checks and shell-preserving route recovery. No backend contract, SQL migration, hosted data, or live-message behavior changed. Authenticated browser and hosted read-only recipient verification remain pending.
