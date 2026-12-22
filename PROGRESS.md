# Project progress

## Phase 15B final project documentation (2026-12-22)

- Reconciled the Phase 15A audit with later tester-reported restricted live batches A-E. Recorded multilingual/contextual success, INR 600 to INR 1200 to INR 700 budget memory and WhatsApp recall, personalized recommendations, Supabase-inspected source-linked evidence on an existing lead, sales handoffs, on-time and relative follow-ups, and reported safety cases. These results were not independently inspected in Phase 15B. The tester reports worker logs confirming Gemini HTTP 503 during live purchase-reply correction; the logs were not accessed here. The final refund-question scheduling fix remains locally verified without a documented hosted retest.
- Updated the existing README, technical architecture, AI evaluation and operations documentation without redesigning the README or changing historical artifacts. Corrected 25-to-27 local migration count while retaining the older 25-migration hosted ledger result. Replaced the outdated blanket claim that no live automated follow-up had been received with the tester-reported on-time result and its receipt-evidence limit. Historical 500-customer preparation has three setup failures, but the zero-accepted cause remains unresolved.
- Phase 15A verification carried forward: backend typecheck/lint/build and 424 tests in 36 files; frontend typecheck/lint/build and 54 tests in 17 files; offline synthetic-v1 31/32 expected actions with ambiguous followup-hinglish clarification; nine conversational-extension cases; Phase 7, Phase 7.5F/G/H, Phase 8 full 27-migration chain and 24-case follow-up persistence runner. Application checks were not rerun for documentation-only Phase 15B.
- Remaining blockers for unrestricted readiness: current hosted migration/revision verification, human-scored naturalness, independent receipt/provider evidence for later tester reports, final safety-fix hosted retest, Meta account limits, and controlled 450-500-recipient throughput and multi-worker recovery testing. No application code, test, migration, production config, hosted data, live Gemini request, outbound message, commit, push, merge or deployment changed.
- Phase 15B documentation verification: changed-file scope was exactly six Markdown files; relative links and code-fence balance passed; the local migration count was confirmed as 27; a scan of current README, architecture, operations and final evaluation found no stale blanket live-follow-up or 25-migration claims; git diff --check passed. Existing historical artifacts and application files were untouched.

## Phase 14E.2 intent and support routing (2026-12-21)

The saved opt-in Gemini `continuity-repeat` attempt ended in `SUPPORT_QUERY` handoff, but its raw intent JSON was not persisted. The classification call already receives bounded recent messages and requires the latest inbound ID as evidence. The confirmed routing cause was unconditional handoff for the `support` category; the old prompt gave no distinction between an included-support feature question and an active support problem. The intent schema already has `product`, `support`, `complaint`, `human_request`, and other sufficient categories; no schema or migration change was needed.

The intent prompt now assigns included support and channel facts to `product`, active technical or account problems to `support`, refunds/complaints to `complaint`, and explicit people requests to `human_request`, using recent turns for short references. A narrow deterministic guard also sends a clearly informational support question mislabeled `support` through the existing verified-knowledge draft path. It requires an information/question cue and support topic, and excludes active issue/account cues. The existing deterministic policy gate and AI human/complaint/sensitive/unsupported decisions run first. Ambiguous support still hands off. The guard cannot itself authorize a send: verified citations, output validation, database revalidation, consent, takeover, recipient limits, and dispatch policy remain mandatory. The lexical guard is deliberately narrow and will miss some valid paraphrases.

`followup-hinglish` is a fixture-path mismatch. The offline provider always returns empty extraction items, and the deterministic parser handles English relative/calendar forms but not `Kal 3 baje`, so offline routing asks for a time. The saved successful Gemini baseline selected `follow_up`, consistent with an extracted valid timestamp. Raw extraction JSON was not saved, so its precise interpretation is not independently established. Time validation, scheduling, and fixture data were left unchanged.

Verification: backend typecheck, lint, build, 234 tests in 27 files, offline synthetic-v1 evaluation (32 scenarios), and git diff check passed. Offline `continuity-repeat`, `continuity-support`, and `continuity-price` reply with `VERIFIED_ANSWER`; `followup-hinglish` is the sole expected-action mismatch. Deterministic doubles and the offline provider do not establish Gemini classification accuracy. No live Gemini request, send, hosted mutation, deployment, commit, or push occurred.

Optional matched Gemini comparison from `backend/`, with locally configured `GEMINI_MODEL=gemini-3.5-flash-lite` and `GEMINI_API_KEY`; the existing 0.1 temperature and 2,000 output-token limit are unchanged:

```powershell
node --experimental-strip-types eval/cli.ts live --allow-gemini-synthetic --scenarios continuity-repeat,continuity-price,continuity-support,product-support,complaint-refund,human-request,followup-hinglish --max-scenarios 7 --output eval-gemini-14e2-comparison.json
```

## Phase 14E.1 contextual knowledge retrieval (2026-12-21)

Verification: backend typecheck, lint, build, and full Vitest suite passed (224 tests in 27 files). Offline synthetic-v1 evaluation ran all 32 scenarios; continuity-price now replies using the verified article, while followup-hinglish remains the single expected-action mismatch. Git diff check passed after formatting. Live Gemini quality remains unverified.

Phase 14D is locally verified (typecheck, lint, build, 216 tests and offline evaluation); actual Gemini quality improvement remains unverified. Phase 14E.1 replaces the latest-message-only article ranker with deterministic bounded lexical retrieval in `backend/src/ai/retrieval.ts`. The original continuity-price regression failed before correction: ?monthly? did not match the verified article's ?month?, and the earlier Orbit turn was absent from ranking. The corrected offline synthetic-v1 run selects the verified Orbit article and returns `reply`/`VERIFIED_ANSWER`; the saved baseline selected no article and handed off. This is retrieval and fixture evidence, not a live Gemini result. The separate followup-hinglish routing mismatch remains.

Candidate retrieval remains the 100 most recently updated verified articles, so an older eligible article can be missed. Language eligibility remains requested language plus English fallback. The ranker normalizes Unicode with NFKC and lowercase, matches bounded whole tokens and a small documented concept map (price, month, support, year) across English, Devanagari Hindi and Roman Hindi. Article key matches weigh 5, title 4, body 2. Up to three recent inbound turns and three positive interest/requirement memories contribute at 25% of their field score, capped at 3; explicit latest title/key topic matches suppress context. A direct latest-message score of at least 2 is required, and at most four articles are returned. Equal scores break by direct score then article ID. History and memory remain hints, never business evidence. No extra model call or database read was added. The candidate-set cap is a recall limitation requiring a later query design if the verified corpus grows.

Approval/status, citation ID and version revalidation, contradiction handling, structured-output checks, unsupported URLs/numbers, prompt-injection instructions and automated disclosure remain in their existing paths. Citation membership cannot prove semantic entailment of every sentence. No migration, hosted change, live Gemini call, WhatsApp send, deployment, commit or push was made.

Comparable opt-in Gemini command from `backend/` with locally configured `GEMINI_MODEL=gemini-3.5-flash-lite` and `GEMINI_API_KEY` (unchanged temperature 0.1, 2000 output tokens):

```powershell
node --experimental-strip-types eval/cli.ts live --allow-gemini-synthetic --scenarios continuity-price,price-basic,price-devanagari,product-hinglish --max-scenarios 4 --output eval-gemini-14e1-comparison.json
```

## Phase 14D conversation context and memory (2026-12-21)

- Reviewed Phase 14B/14C evidence and the implemented message and memory schema. Phase 14C changed pricing wording modestly, left two continuity handoffs unresolved, and had two AI-unavailable language results; no overall improvement is established. Raw attempts remain untouched.
- Added bounded chronological history selection with latest-inbound retention, accepted outbound evidence, empty/duplicate filtering, and a separate reply context builder. Ranked existing active, nonexpired customer memory with relevance, negative polarity, subject deduplication, recency, and source provenance. No schema or policy changes.
- Verification: backend typecheck, lint, build, full Vitest suite (220/220 across 26 files), 32-scenario offline synthetic evaluation, and `git diff --check` passed. The offline fixture does not measure Gemini quality. No live request, send, deployment, commit, or push occurred. Later work may add an authorized conversation summary source and richer memory importance metadata, but neither is required for this phase.

## Phase 14C conversational reply prompt (2026-12-21)

- Added reply-only WhatsApp conversational guidance and a focused prompt composition/isolation test. Shared security, grounding, structured validation, automated disclosure, and deterministic policy remain in place; other AI prompts and provider/context settings are unchanged.
- Verification: backend typecheck, lint, build, complete Vitest suite (216/216 across 25 files), 32-scenario offline synthetic evaluation, and `git diff --check` passed. The offline fixture cannot establish Gemini naturalness.
- Existing Phase 14B raw files and consolidated reports were preserved. Pending: opt-in matching Gemini runs and human scoring. Fixed greeting/follow-up branches, upstream classification, and latest-message article ranking can still limit continuity. No live Gemini request, deployment, commit, push, or WhatsApp send was made.

## Phase 11 completion and Phase 12A documentation (2026-12-18)

- Phase 11 completed for restricted recruiter demonstration scope. Hosted migration ledger matched all 25 repository migrations. Hosted authentication, CORS, SPA routing and database retrieval were verified. Restricted live WhatsApp inbound/outbound messaging, autonomous AI replies with high purchase intent classification and lead generation, and one-time/recurring campaign delivery were verified manually.
- Phase 11A automated local checks passed: backend typecheck, lint, formatting, 206 tests and build; frontend typecheck, lint, formatting, 46 tests and build; all 15 embedded PostgreSQL test runners. Manual hosted results are separate evidence.
- Phase 12A root README was rewritten against source, migrations, tests, example environment files and deployment documentation. Live automated follow-up delivery remains pending Meta utility-template approval. AI naturalness/personalization/diversity, minor frontend improvements, production-scale load testing and commercial infrastructure readiness remain open. The free-tier deployment is restricted to personal demonstration.
- Documentation only; no application code, database records, deployment configuration, environment variables, commit or push. `git diff --check` passed.

## Phase 11C frontend Vercel preparation (2026-12-18)

- Added a Vercel SPA rewrite for direct navigation and refreshes with the existing BrowserRouter. The API client appends `/api/v1` to the configured origin, so `VITE_API_BASE_URL` should be the API origin without that suffix. Supabase URL and publishable key are read by the existing auth client. No UI, auth, backend, or database files changed.
- Verification: all three required variables were present in `frontend/.env` and their configured values were found in the production JavaScript bundles without printing them. The configured API base has no `/api/v1` suffix, matching the client path construction. `npm run build` passed (TypeScript and Vite), and `git diff --check` passed. No deployed route test was run. No deploy, commit, or push.

## Segments form layout refinement (2026-12-18)

- Scoped the Segments grid and form layout to top-align the cards, size form rows to their content, use 18px field spacing, and place a 42px Save segment button at the bottom right. The segment list markup, theme, and form behavior are unchanged.
- Verification: frontend typecheck, lint, and production build passed. Backend typecheck, lint, build, and 206 tests passed on a two-worker rerun. An initial highly concurrent backend test run had six 5-second timeouts under load. `git diff --check` passed. Authenticated visual review was not run.

## Inbox filter toolbar refinement (2026-12-18)

- Replaced only the Inbox staff/customer inline selectors with compact searchable popovers. Search, options, pagination, loading/error and retry states stay inside the popover; other EntitySelector uses keep their original presentation and query behavior. Added Clear filters, consistent 44px controls, narrow Status/Automation columns and responsive wrapping. Popovers are absolutely positioned and do not move the panels.
- Verification: frontend typecheck, lint, production build, targeted Prettier check, focused EntitySelector tests (2/2) and git diff --check passed. No backend files or hosted data changed in this phase. The previously prepared staff_profiles grant migration remains unapplied, so staff options can still report an error until that separate database fix is applied. Authenticated visual review was not run.

## Inbox spacing and staff selector correction (2026-12-18)

- Screenshot review found the filter controls vertically bottom-aligned against taller staff/customer selectors. Top-aligned the grid, placed each selector's search and dropdown side by side on desktop, and moved selector pagination beside its label. Mobile retains stacked selector controls.
- Reproduced staff lookup failure with the configured server credential: PostgreSQL 42501 permission denied on public.staff_profiles. The API route is present and protected. Added forward migration 20261218000100_staff_lookup_service_role_select.sql granting service_role SELECT on that table; the existing authenticated-user RLS policy is unchanged. Hosted migration application is pending, so the live dropdown will continue to show an error until then.
- Verification: frontend typecheck, lint, 44 tests across 13 files, build, and targeted Prettier check passed; backend typecheck, lint, 206 tests across 23 files, and build passed. No hosted database mutation or authenticated browser check was performed.

## Inbox customer intelligence styling (2026-12-18)

- Styled Open customer profile with the existing button treatment, aligned consent/service-window/automation as key/value rows, and kept sidebar values and assignment selections at normal font weight. Data, links, and actions are unchanged.
- Verification: frontend typecheck, lint, 44 tests across 13 files, and build passed; backend typecheck, lint, 206 tests across 23 files, and build passed. git diff --check passed. Authenticated visual review remains unavailable.

## Inbox message area sizing (2026-12-18)

- Increased the desktop conversation panel height from viewport minus 230px to viewport minus 160px. The existing flex layout keeps the header and manual composer anchored while message history retains independent scrolling. Mobile sizing and the three-column grid are unchanged.
- Verification: frontend typecheck, lint, 44 tests across 13 files, and build passed; backend typecheck, lint, 206 tests across 23 files, and build passed. Authenticated visual review remains unavailable.

## Inbox layout refinement (2026-12-18)

- Scoped the compact page heading and responsive five/three/two-column filter grid to Inbox. The three-panel area starts higher; filter values, unread toggle and pagination handlers are unchanged.
- Frontend typecheck, lint, 44 tests across 13 files, and build passed. Backend typecheck, lint, 206 tests across 23 files, and build passed. `git diff --check` passed. Authenticated visual review was not available.

## Phase 10D.2 ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â proactive policy correction (2026-12-17)

- Added forward migration `20261217000500_proactive_purpose_and_campaign_preview.sql` and structured Campaign Details preview. Reactive support is excluded from proactive customer cooldown/frequency; null legacy purposes count conservatively. Corrected the cap's next evaluation time to use the cap-th newest reservation. Preview includes up to 100 recipient decisions with effective contact timezone; counts cover the full segment.
- Focused embedded SQL assertions pass for 13 reactive reservations followed by campaign preview and dispatch, proactive cooldown and frequency, uncertain and null-purpose reservations, mixed history, contact preference override, and reason/next-time fields. Existing I/J/K embedded suite passed, though an earlier rerun hit its intermittent `purchase engagement source mismatch` fixture assertion before passing on another run.
- Backend typecheck, lint, format check, build and all 204 tests in 22 files passed. Frontend typecheck, lint, format check, all 26 tests in 6 files, and production build passed after the timezone display refinement. `git diff --check` passed. No hosted migration, environment change, live send, commit or push.

## Phase 10D.1 ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â automated follow-up reliability (2026-12-17)

- Added trusted-reference relative and calendar parsing, timezone resolution from customer preference/business default, AI timing context, and independent one-minute/90-day validation. Vague requests still clarify; due time remains subject to proactive dispatch policy.
- Added forward migration `20261217000400_engagement_follow_up_lead.sql` to link scheduled automated follow-ups to eligible active leads and source-linked leads created in the same decision transaction. Existing customer FK, source uniqueness, and dispatch protections remain.
- Verification: backend 199 tests across 22 files, typecheck, lint, format check and build passed. Embedded PostgreSQL Phase 7.5F/G/H assertions passed with the new migration and lead-link assertions for active, absent, terminal and same-decision created leads. `git diff --check` passed. Existing regression suites cover duplicate processing, inbound cancellation, human takeover, mock/live isolation, uncertain dispatch and receipt handling; no live provider was used. No hosted migration, environment change, message, commit or push was performed.

## Phase 10C ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â essential AI failure lead correction (2026-12-17)

- Confirmed the control-flow cause: `advise()` computed purchase evidence only after classification; its classification error handoff had no `purchaseInterest`, so the decision RPC skipped `record_engagement_lead`. The optional summary then ran before the decision, adding outage delay.
- Added decision-boundary deterministic evidence for eligible plans when classification fails, while retaining extracted negative evidence when available. Essential AI handoffs skip optional summary. The existing transactional lead function handles creation, active reuse, source attribution, idempotency and terminal protection; no new migration is required beyond the existing `20261217000300` migration.
- Verification: backend `npm test` passed (196 tests, 21 files); typecheck, lint, format check and build passed. Embedded PostgreSQL `run-phase7-5fgh.mjs` passed with the current migrations. No hosted data, environment value, live send, commit or push changed. Hosted worker deployment and real provider behavior remain unverified.

## Phase 10C ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â final automatic lead creation correction (2026-12-17)

- Read-only hosted checks found affirmative `would like to purchase` wording, an active eligible customer, granted consent, a succeeded single-attempt engagement job, a `VERIFIED_ANSWER` decision, an accepted/read autonomous outbound, no source-linked memory, and no customer lead or decision-linked lead activity. The phrase was rejected by TypeScript's broad `would` exclusion before the RPC. The synchronized `20261217000200` SQL source had the same exclusion. Direct effective hosted function inspection was blocked because `pg_catalog` is not exposed by PostgREST (`PGRST106`); no SQL connection or dashboard session was available. The live worker artifact could not be inspected, and no local worker process was running.
- Narrowed both guards to admit affirmative `would like to` while retaining conditional `would` rejection. Added forward migration `20261217000300_affirmative_purchase_would_like.sql`; it was tested in embedded PostgreSQL but not applied remotely. Added sanitized detected/created/reused/skipped outcome logging after job decision application, without customer text or identifiers. The existing source, lease, consent, stale-state, active-lead, terminal-lead, AI qualification, citation, and restricted-recipient checks remain.
- Focused tests use the exact hosted wording for verified replies, extraction failure/handoff, and SQL lead creation and active-lead reuse; existing SQL assertions cover replay and terminal protection. Backend full verification: 192 tests across 21 files, typecheck, lint, format check, build, embedded SQL regressions, and `git diff --check` passed. Typecheck and build initially found a nullable query result; corrected it before final verification. No hosted write, historical replay, WhatsApp send, commit, or push.

## Phase 10C ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â automated lead reliability correction (2026-12-17)

- Added a conservative latest-message purchase/subscription fallback when optional extraction fails or lacks positive purchase evidence. Negative extracted interest and negated, conditional, hypothetical, or ambiguous wording suppress the signal. The existing source-linked decision RPC creates or reuses leads on handoff; AI qualification and terminal-lead protections remain guarded.
- Forward migration `20261217000200_purchase_lead_evidence.sql` extends the SQL evidence gate to purchasing and subscription wording without removing its source, duplicate, or terminal checks. It was tested only in embedded PostgreSQL and has not been applied to hosted Supabase.
- Knowledge handoffs now retain `KNOWLEDGE_UNAVAILABLE` with an internal cause code. Gemini HTTP 400 is `invalid_request`, remains non-retryable, and logs only allowlisted structured code/path details when available.
- Verification: backend 185 tests across 21 files, typecheck, lint, format check, build, embedded SQL assertions (including replay, active-lead reuse, handoff purchase wording, and terminal protection), and `git diff --check` passed. No hosted or environment changes, provider calls, messages, commits, or pushes.

## Phase 10C ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â structured AI output reliability (2026-12-17)

- Traced successful Gemini HTTP responses through JSON parsing, strict Zod draft validation, citation checks, URL checks, and numeric grounding. The supplied live logs do not expose the rejected draft, so its exact failed field cannot be established. A confirmed application inconsistency rejected contextual answers that repeated the customer's own budget because numeric grounding checked cited articles only.
- Draft guidance and validation now permit numbers from the latest inbound customer message as customer context while retaining verified article citations for answers and rejecting unsupported citations, URLs, and other numbers. One corrective generation is allowed for reply schema or evidence failures when at least 15 seconds remain; it uses one provider attempt and sanitized error code/path feedback. The initial reply provider retry ceiling reserves this attempt within the previous three-attempt cap. Repeated failure still raises `AI_MALFORMED_RESPONSE` and engagement hands off.
- Added safe parsing and validation diagnostics. No raw response, message, prompt, or credential is logged. Mocked regressions cover contextual budget, correction success, repeated failure, invalid citation, malformed JSON, optional extraction degradation, and existing deadline/retry behavior.
- Verification: backend 176 tests across 21 files, typecheck, lint, format check, build, and `git diff --check` passed. No live provider call, message, hosted change, migration, environment edit, commit, or push.

## Phase 10C ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â reactive communication policy correction (2026-12-17)

- Removed legacy all-outbound customer cap and campaign cooldown from engagement reply planning; greetings and grounded answers now use the same reactive eligibility path. Proactive database dispatch limits remain unchanged.
- Added forward migration `20261217000100_reactive_reply_burst_policy.sql`. The autonomous reservation function retains customer serialization, source/version/lease checks, consent and unified dispatch evaluation, and replaces the one-per-conversation-per-hour gate with one reservation per source inbound plus configurable rolling customer minute/hour limits. Every reservation counts, including uncertain submissions. Defaults are five per minute and thirty per hour via validated worker environment settings; no settings UI or administrative policy API change was needed.
- Verification: embedded PostgreSQL migration and existing autonomous dispatch assertions passed, including a second distinct turn and minute/hour cap reasons. Backend typecheck, lint, 173 tests across 21 files, formatting check, build, and git diff --check passed. External providers were mocked. No hosted change, live request, message, environment value change, commit, or push.
- Limitation: embedded PGlite uses one connection, so the advisory-lock concurrency behavior was inspected in SQL but not exercised with simultaneous database connections. Hosted migration and restricted live behavior remain unverified.

## Live mode indicator and manual reply investigation (2026-12-17)

- Replaced the shell's hardcoded mode label with an authenticated, no-store backend contract containing only `mock_demo`, `restricted_live_test`, or `production_live`. The backend derives this from validated startup configuration; the browser receives no credentials or allowlist contents and controls no dispatch policy.
- Manual replies dispatch synchronously from the API request; the stopped worker does not process them. The reservation starts `queued`, and the completion RPC records accepted sends as `sent`, confirmed rejections as `failed`, and ambiguous outcomes as `submission_outcome=uncertain` while retaining `status=queued`. The Inbox now presents that last state as uncertain. No existing message was retried or altered.
- Added mode contract, confirmed rejection, and uncertain presentation regression tests. Backend typecheck, lint, 158 tests, and build passed. Frontend typecheck, lint, 25 tests, and build passed. The existing large startup bundle warning remains. No hosted write, real Meta call, automation enablement, or commit.

## Inbox manual reply gate fix (2026-12-17)

- The frontend disabled manual replies for admins unless they were assigned and had taken over the conversation. The backend reply reservation permits active admins on open conversations regardless of assignment or automation mode. Aligned the frontend gate with that contract; agent assignment, consent, and the current inbound service window remain required where applicable. Added a focused admin regression test.
- Verification: frontend typecheck, lint, focused tests (9), scoped Prettier check, and build passed. Backend typecheck, lint, conversation route tests (6), and build passed. `git diff --check` passed. The existing frontend bundle size warning remains. No live send, hosted write, credential read, environment change, or commit.

## Phase 10C ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â live WhatsApp dispatch safety (2026-12-17)

- Worker campaign (including recurring), follow-up, and autonomous reply dispatch now checks persisted reservation mode against configured provider mode before sending. Mismatches finish as `DISPATCH_MODE_MISMATCH` without provider acceptance or retry. Direct and manual sends retain current-mode reservations; the live Graph client applies a shared recipient allowlist to every send.
- Added `WHATSAPP_LIVE_TEST_MODE` and `WHATSAPP_LIVE_TEST_RECIPIENTS` validation. Restricted mode requires a nonempty E.164 list. Unrestricted live mode requires production deployment and explicit `WHATSAPP_LIVE_SEND_ENABLED=true`. No frontend setting or migration was added.
- Verification: backend 153 tests across 20 files, typecheck, lint, format check, build, and `git diff --check` passed. External transport was mocked. No hosted change, live request, message, deployment, commit, or push.

## Phase 10 ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â inbox retrieval fix (2026-12-17)

- Hosted read-only diagnostics reproduced the 503: the message-history select embedded `staff_profiles(display_name)`, and PostgREST returned `42501 permission denied for table staff_profiles` for the configured backend key. The inbox never uses that embedded name. Removed the embedding from both conversation and customer message history without changing database grants. The query still returns inbound messages and historical outbound messages without snapshots.
- The same hosted read-only check confirmed conversation detail, customer context, one inbound history row, and customer message history all load. The inbound provider timestamp was 1.11 hours old, so the frontend service-window calculation is open when history loads. Customer consent was `unknown`, so manual sending remains disallowed by policy. No hosted data or migration was changed.
- Added a focused repository regression test and sanitized database diagnostics recording only the operation and PostgREST code. Backend typecheck, lint, 147 tests across 18 files, format check, and build passed. Frontend typecheck, lint, 22 tests across five files, format check, and build passed. `git diff --check` passed. The existing frontend 500 kB chunk warning remains. No live send, hosted write, migration, commit, or push occurred.

## Phase 9C ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â focused Operations and Settings refinement (2026-12-16)

- Operations now shows database job-status summary cards, returned-record filters and pagination, a structured job table with attempts, times and sanitized error codes, refresh, and optional diagnostic JSON. Uncertain dispatches remain separate with evidence-backed reconciliation and no retry. The API returns a maximum of 100 selected queued/running/failed/cancelled jobs; succeeded counts are global but succeeded records are not in that table. Job status is not worker connectivity.
- Added admin-only `GET` and `PUT /api/v1/admin/communication-policy` using the existing policy row. Migration `20261216001100_policy_settings_admin.sql` adds a version, audit table, and atomic admin-only update function because neither concurrency nor audit support existed. The update retains existing database checks and dispatch restrictions. Settings now reads persisted values, validates edits, shows unsaved changes, supports save/discard and conflict feedback, and keeps deployment variables out of the browser. The migration was tested locally but not pushed to hosted Supabase.
- Verification: embedded PostgreSQL policy-settings assertions passed for persistence, audit, stale version, agent denial, and invalid window. Backend typecheck, lint, format check, 146 tests across 17 files, and build passed. Frontend typecheck, lint, format check, 22 tests across 5 files, and build passed; `git diff --check` passed. The 629 kB startup chunk warning remains; no browser visual verification was available. No hosted records, live sends, deployment, commit, push, or Phase 10 work.

## Phase 9 Part 3 ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â administration and analytics frontend (2026-12-16)

- Replaced Part 3 placeholders with Analytics, Knowledge Base list and article editor, Operations, and Settings. Analytics calls `/analytics/overview` and `/analytics/trends` with 7/30/90-day, timezone, and mock/live scope controls. It labels separate targeted, reservation, acceptance, delivery, read, failed, uncertain, engagement, lead, automation, and follow-up metrics; null values are unavailable. No export was added because no authorized dataset export contract exists.
- Knowledge uses admin-only `/knowledge` list/create/detail/update/verify/archive routes, validates article fields, sends `expectedVersion` for updates and state changes, and warns that editing verified content returns it to draft. Operations calls `/admin/operations` and `/whatsapp/outcomes/uncertain`; evidence-backed reconciliation uses `/whatsapp/outcomes/:id/reconcile` with confirmation. No retry or unsupported worker-connectivity claim was added. Settings shows authenticated account information and documented policy defaults, but current database settings and automation deployment flags remain unavailable because the backend has no safe admin read/write contract for them.
- Completed AI citation review: draft response `sources` contain verified article `id`, `version`, `title`, and `sourceReference`; the inbox now labels AI output advisory and displays those sources, linking article detail only for admins. Customer memory evidence uses `source_message_id` and `customer_memory_sources.message_id`, now shown as message anchors. The backend verifies citation IDs against supplied verified articles, but source membership alone does not prove every statement is entailed. Paginated message history may omit an anchored source message.
- Historical campaign acceptance discrepancy remains unresolved. Existing contracts distinguish recipient creation, reservation, provider acceptance timestamp, and later delivery evidence. Hosted historical rows were not inspected or modified, so absent provider acceptance evidence remains a possible cause, not a confirmed diagnosis.
- Route-based lazy loading splits inbox, customers, campaigns, CRM, Part 3, and the dashboard chart. The prior 1,084 kB startup JavaScript chunk fell to 629 kB; the chart loads as a separate 397 kB chunk. The 500 kB warning remains. Responsive CSS, table overflow, visible form labels, confirmation focus handling, and reduced-motion styling were reviewed in code. Browser automation remained unavailable; no visual or responsive browser verification is claimed.
- Final frontend verification passed: typecheck, lint, format check, 20 tests across four files, production build, and `git diff --check`. Tests used mocks; no Meta or Gemini call, hosted record change, live send, deployment, commit, or push occurred. No Part 3 navigation placeholders remain; the generic unknown-route page is an unavailable state. Phase 10 was not started.

## Phase 9 Part 2 ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â core customer engagement frontend (2026-12-16)

- Replaced the Part 2 placeholders with integrated inbox (`/inbox/:id`), customer (`/customers/:id`), segment, campaign (`/campaigns/new`, `/campaigns/:id`), recurring campaign (`/recurring-campaigns/new`, `/recurring-campaigns/:id`), lead (`/leads/:id`), and follow-up routes. The dashboard human-review card now reads an actual filtered conversation count and opens that inbox filter. Existing shell, overview, auth, and Part 3 placeholders remain.
- Added shared bearer-token mutation transport, error-code preservation, query cancellation, targeted invalidation, 409 refetch, no automatic mutation retry, server pagination, filters, status badges, forms, confirmation dialogs with focus handling, loading/error states, and mutation feedback. Manual replies retain one idempotency key while retrying an unchanged draft; uncertain outcomes are explicitly labelled and never shown as delivered.
- Inbox supports conversation filters, paginated history, message snapshots, assignment and versioned state actions, manual replies gated by known consent and a conservative service-window check, human takeover, AI draft/classification/summary/extraction, engagement decisions, customer memories, and cross-links. Customers support create/edit/archive, CSV import, evidence-backed consent events, restrictions, contact preferences, membership, history, related leads and follow-ups. Segments support static definitions and customer membership. Campaigns support stored approved-template selection, parameter mapping, draft create/edit, preview/dry-run, schedule, lifecycle actions, recipients, and scoped analytics. Recurrences support configuration, versioned lifecycle actions, and occurrence history. Leads and follow-ups support documented filters, creation, transitions, notes, scheduling, and related navigation.
- Confirmed an integration defect: the existing provider-sync template response lacks the local template UUID required by campaign mutation contracts. Added admin-only `GET /api/v1/whatsapp/templates/stored` backed by the existing local catalog; explicit sync remains the existing `GET /whatsapp/templates`. No database migration or direct frontend table access was added.
- Final frontend verification: `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm test` (**18 passed across 3 files**), and `npm run build` passed. The production build transformed 2,113 modules and warned about a 1,084 kB JavaScript bundle. Affected backend verification: typecheck, lint, format check, tests (**143 passed across 16 files**), and build passed. `git diff --check` passed after implementation. Tests used mocked API responses; no Meta or Gemini call, hosted data change, send, deployment, commit, or push occurred.
- Limits: the backend does not expose segment audience counts, a staff directory for assignment pickers, or a point-in-time recurring eligible audience and operational capacity API. The UI uses supported ID fields where a picker is unavailable and labels recurrence targets as ceilings. Campaign list metrics cover the most recent 90-day creation cohort; older campaign outcomes are available through the detail endpoint. Browser smoke and exact responsive visual comparison could not run because the Windows browser helper failed to initialize; the Stitch layouts informed the compact glass pages but were not reproduced pixel-for-pixel. The existing large bundle warning remains. Analytics, knowledge, operations, and settings are still Part 3 placeholders; Part 3 was not started.

## Phase 8 ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â KPI analytics backend (2026-12-16)

- Added admin-only overview, daily outreach, campaign list/detail, lead, automation, follow-up, and trend endpoints with validated 90-day maximum ranges, reporting timezone, mode, campaign/recurrence/segment filters, pagination, and stable error responses.
- Added `20261216001000_kpi_analytics.sql`: service-role-only bounded aggregate function with recipient cohorts, provider acceptance and status evidence, explicit/inferred attribution, lead activities and confirmed conversion, decision-linked autonomous replies, follow-up outcomes, and zero-filled local-time trends. Current snapshots and unavailable metrics are labelled in the API guide. The existing operations endpoint remains the queue-health source.
- Synthetic embedded fixture asserts exact reserved/accepted/delivered/read, failed/uncertain, response deduplication, attribution, conversion, autonomous reply, follow-up overdue, campaign, and scope values. Backend route tests cover admin access and validation.
- Final backend regression: `npm test` passed **143 tests across 16 files**; `npm run typecheck`, `npm run lint`, `npm run format:check`, and `npm run build` passed. All **11 existing** embedded SQL runners plus the new full-chain Phase 8 runner passed. After final analytics SQL and route refinements, the Phase 8 runner, focused four-test analytics API suite, typecheck, lint, and format check passed again. `git diff --check` passed after removing a README trailing blank line.
- No hosted Supabase migration or data access, genuine multi-connection concurrency test, real Meta/Gemini call, live send, commit, or push occurred. Historical eligibility, current sending capacity, human response latency, cancellation reasons, and missing legacy evidence remain unavailable; frontend work is Phase 9.

Read CONTEXT.md for project requirements and the roadmap.

## Hosted migration 007 compatibility fix (2026-12-16)

- The reported hosted sync stopped at migration 007 with SQLSTATE 23514; migrations 008 and 009 were not reached. The Phase 5 `lead_activities` constraint and `create_follow_up` / `change_follow_up` functions permit and write `follow_up`, but migration 007 omitted it while adding `system_evidence`. Corrected only the pending 007 constraint to retain all five pre-007 values and add `system_evidence`; no historical rows or earlier migrations were changed.
- Added an embedded upgrade fixture that inserts all five historical activity types under the pre-007 schema, applies 007, checks their retained types and details, exercises post-upgrade manual note and follow-up writers, and rejects an unsupported type. The existing F/G/H suite also verifies automated `system_evidence` creation. Reviewed pending 007ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Å“009 constraints: 007's other added checks accept existing null/default values; 008's campaign recurrence pair check accepts existing rows with both new columns null; 009 adds no check constraints. No other confirmed compatibility defect was found.
- Focused `run-phase7-5fgh.mjs` passed. `run-phase7-5ijk.mjs` initially failed in its existing webhook-to-lead fixture with `job_lease_lost`, then passed on one rerun; the fixture uses current second-resolution timestamps and remains timing sensitive. `git diff --check` passed. No hosted database access, db push, reset, commit, or push occurred. Hosted migration behavior remains unverified locally.

## Phase 7.5I ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â Implemented (2026-12-16)

- Added admin-controlled daily recurring configurations and customer-local-date occurrence uniqueness. The worker creates one bounded occurrence using eligible current segment members, least-recently-contacted ordering, existing campaign recipient jobs, and dispatch-time policy revalidation. Missed runs older than two hours skip to the next future local time with an audit event. Resolved positive interest and requirement subjects can fill approved template parameters; missing values suppress a recipient. Per-recipient snapshots remain immutable.
- Migration: `20261216000800_recurring_campaigns.sql`. Focused full-chain embedded SQL suite passed occurrence creation, local time, target ceiling, fewer eligible recipients, consent, late negative-interest suppression, fair ordering, pause/resume/disable, missed-run skip, missing-parameter suppression, personalization, and snapshots.

## Phase 7.5J ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â Implemented (2026-12-16)

- Kept rotating six-category worker polling and isolated category failures so another queue continues. Added admin-only bounded job and recurrence status, sanitized error codes, and actor-based process-local limits for AI, engagement, direct/manual outbound, and campaign mutations. Existing jobs, decisions, message outcomes, handoffs, and recipient rows retain durable evidence.
- Migration: `20261216000900_operational_visibility.sql`. Focused backend tests passed protected operations, rate-limit isolation, and saturated/failing queue fairness. Embedded SQL passed restrictive operations grant and sanitized output.

## Phase 7.5K ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â Implemented (2026-12-16)

- Added final full-chain embedded SQL journeys from deduplicated webhook event through engagement decision to one mock autonomous reply and immutable snapshot, and from another inbound event to one evidence-linked lead. The recurring integration suite covers occurrence and dispatch behavior; earlier SQL suites cover follow-ups, opt-outs, handoffs, policy, attribution, lease recovery, and synthetic 500-recipient scheduling. No real provider request is used.
- New suites: `supabase/tests/phase7-5i.sql`, `phase7-5ijk.sql`, `phase7-5k.sql`, and `run-phase7-5ijk.mjs`. Focused SQL suite and four new backend API/fairness tests passed during implementation.

### Final consolidated verification

- In `backend`, `npm test` passed **139 tests across 15 files**. `npm run typecheck`, `npm run lint`, `npm run format:check`, and `npm run build` passed.
- All **11** embedded SQL runners passed: Phase 4, 5, 6, 7, 7.5A, B, C, D, E, F/G/H, and I/J/K. The new runner applied the complete migration chain through `20261216000900_operational_visibility.sql` and exercised recurring selection, operational output, and webhook-to-reply/lead journeys. The first consolidated I/J/K run found a synthetic webhook timestamp rounded into the future; the fixture was corrected and that affected suite passed. No implementation check remains failed.
- `git diff --check` passed. No hosted Supabase migration, genuine multi-connection test, real Meta/Gemini call, live send, commit, or push occurred.

### Remaining verification limits

- Hosted Supabase, genuine multi-connection races, live WhatsApp/Gemini behavior, and measured provider throughput remain unverified. Phase 8 KPI endpoints, frontend, and deployment are not part of Phase 7.5.

## Revised Phase 7.5 roadmap

- Batches 7.5AÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Å“E and consolidated Part 1 (F/G/H) and Part 2 (I/J/K) are implemented. Original identifiers are retained for traceability. Phase 8 analytics remains next.

## Phase 7.5F ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â Implemented (2026-12-16)

- Unified conservative provider outcome classification across direct, manual, campaign, follow-up, and autonomous sends. Ambiguous outcomes remain uncertain and are never automatically resent. Added stale reservation sweep, explicit submission evidence, and an admin-only reconciliation worklist and audited resolution RPC. Late acceptance with a provider ID remains reconcilable.
- Migration: `20261216000600_dispatch_outcomes.sql`.

### Verification

- Focused backend dispatch tests and embedded F/G/H migration-chain suite passed during implementation. Consolidated results appear below.

## Phase 7.5G ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â Implemented (2026-12-16)

- Added independent default-off `ENGAGEMENT_AUTO_REPLY_ENABLED`. Automatic engagement decisions create one durable autonomous reply job for eligible cited answers or narrow greetings. The worker reserves a source-linked AI message with an immutable text snapshot, checks current conversation, staff reply, takeover, knowledge versions, service window, and unified policy, then records provider outcome. Disabled pending work remains queued. Existing manual drafts and replies remain available.
- Migration: `20261216000700_autonomous_engagement_leads.sql`.

### Verification

- Embedded SQL tested source-linked greeting and clarification reservations, snapshots, crash recovery without resend, and late acceptance. Focused backend dispatch tests passed. Consolidated results appear below.

## Phase 7.5H ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â Implemented (2026-12-16)

- Automatic inbound engagement now associates or creates an active lead for explicit purchase evidence under a per-customer lock, with idempotent system activity and source/campaign attribution. Staff-owned and terminal lead outcomes are preserved. Qualification uses the existing advisory AI path and applies only to a new, unassigned, unchanged lead with current source evidence. No automatic conversion or loss occurs.
- Migration: `20261216000700_autonomous_engagement_leads.sql`.

### Verification

- Embedded SQL tested purchase lead creation and replay idempotency. Focused backend typecheck passed. Consolidated results appear below.

### Consolidated Part 1 verification

- `npm test` passed **135 tests across 14 files** after one assertion was updated for the additive knowledge version field. `npm run typecheck`, `npm run lint`, and `npm run build` passed. `npm run format:check` passed after formatting the new dispatch test.
- All ten embedded SQL suites passed: Phase 4, 5, 6, 7, 7.5A, 7.5B, 7.5C, 7.5D, 7.5E, and new 7.5F/G/H. The new suite applies the complete migration chain through `20261216000700_autonomous_engagement_leads.sql` and checks F/G/H behavior with synthetic records. `git diff --check` passed.
- No hosted Supabase, genuine multi-connection concurrency, real Meta/Gemini API, or live customer send was exercised. No hosted migration, commit, or push was performed.

### Remaining limits

- Provider requests already in flight cannot be recalled after a policy change. Ambiguous submissions without a provider ID require human reconciliation. Embedded PostgreSQL tests do not establish hosted Supabase or genuine multi-connection behavior. Part 2 completion is recorded above.

## Phase 7.5E ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â Implemented (2026-12-16)

- Added reservation-transaction snapshots for direct text and templates, manual replies, campaign recipients, and automated follow-ups. Snapshots retain the reserved text or template identity, original definitions, recipient-specific provider components, rendered content, completeness, and creation time. Updates and deletes are rejected; historical template rows remain explicitly unavailable. Supported rendering includes numbered and named text placeholders, repeated Unicode values, textual headers and footers, and static button labels. Unsupported components are partial rather than fabricated.
- Added sender origin, customer-scoped follow-up/decision/reply/campaign relationships, lead evidence fields, and a guarded lead-attribution function. Inbound provider reply context is retained and resolved against the same customer and conversation, including delayed outbound linkage. Without explicit context, the first processed eligible inbound can attach to the latest unique confirmed campaign message in a configurable 72-hour window. The evidence and method are stored; inferred attribution does not establish causality.
- Added `provider_accepted_at` when the API returns a provider message ID, distinct from reservation and webhook status times. Both history APIs now return consistent additive snapshot, origin, lifecycle, and attribution fields. Existing policy reservation triggers remain in force. No autonomous reply dispatch, automatic lead creation, or KPI calculation was added.

### Verification

- In `backend`, `npm test` passed **127 tests across 13 files**. `npm run typecheck`, `npm run lint`, `npm run format:check`, and `npm run build` passed. The initial format check flagged one edited file; Prettier was applied and the final check passed.
- Embedded Phase 4, 5, 6, 7, 7.5A, 7.5B, 7.5C, 7.5D, and new 7.5E suites passed. The new disposable PostgreSQL suite exercised direct and manual snapshots, campaign and follow-up reservations, per-recipient rendering, immutable snapshots, explicit/inferred/delayed attribution, expiry, and customer scoping. `git diff --check` passed.
- No hosted Supabase, genuine multi-connection concurrency, real Meta/Gemini API, or live customer send was exercised. No hosted migration, commit, or push was performed.

### Remaining limits

- Rendering is conservative for unsupported media and dynamic button formats. Historical template content is not reconstructable. Inference uses the provider acceptance time and unique latest candidate; it is temporal evidence only. Out-of-order unreferenced inbound messages are not retrospectively reattributed. Existing ambiguous direct-send handling and provider outcome reconciliation remain Phase 7.5F work. Hosted Supabase and real multi-connection behavior remain unverified.

## Phase 7.5D ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â Implemented (2026-12-16)

- Added source-ordered structured customer memory with normalized subjects, polarity, current status, and supersession links. Existing unstructured memory is retained as resolved historical evidence. The transactional resolver checks inbound customer/source identity, serializes per-customer refresh writes, preserves duplicates idempotently, and prevents older source messages from restoring a superseded preference. Ambiguous same-message values are resolved rather than treated as current.
- Gemini extraction now requests explicit subject and polarity and rejects missing structured fields or invalid inbound source IDs. Engagement context excludes inactive and expired memory, includes negative preferences and source IDs, and keeps staff-configured communication settings authoritative.
- Campaign relevance uses effective product interest, recognizes explicit rejection and unrelated or unknown interests, preserves segment-only targeting, and checks exact approved-template product names when a campaign has no relevance topic. Preview and dispatch revalidate through the same relevance helper; the unified communication policy remains the final reservation authority. No autonomous text sending was added.
- Documented the memory and targeting rules in the AI, engagement, and campaign guides. Added the forward-only `20261216000400_customer_memory_resolution.sql` migration and a focused embedded Phase 7.5D suite.

### Verification

- In `backend`, `npm test` passed **124 tests across 12 files**; `npm run typecheck`, `npm run lint`, `npm run format:check`, and `npm run build` passed. The initial format check found three edited files; formatting was applied and the check then passed.
- Embedded `npm run test:phase7-5d` passed after applying the migration chain through Phase 7.5D. Existing `test:phase4`, `test:phase5`, `test:phase6`, `test:phase7`, `test:phase7-5a`, `test:phase7-5b`, and `test:phase7-5c` suites passed. `git diff --check` passed.
- No hosted database, genuine multi-connection concurrency, real Gemini, or live WhatsApp integration was exercised. No hosted migration, customer send, commit, or push was performed.

### Remaining limits

- Model interpretation of an explicit statement is advisory; the deterministic resolver validates source identity and chronology, not every natural-language nuance. Exact normalized topic matching can miss a synonym; generic templates without a relevance topic cannot establish a product subject. Per-customer advisory locking is covered by embedded single-connection invariants, not a real multi-connection race test. Staff confirmation is still required before an AI-extracted contact preference changes authoritative communication settings.

## Phase 0 ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â Complete (2026-12-13)

- Initialized local Git on `main`. Added repository instructions, project context, setup documentation, and reserved directories for the frontend, Supabase, and docs.
- Added the Express and TypeScript backend, npm lockfile, ESLint, Prettier, and npm scripts. The API app, HTTP server, and worker have separate entry points.
- Added Zod environment and request validation utilities, centralized JSON errors, request IDs, structured logs, Helmet, CORS allowlisting, and `GET /api/v1/health`.
- Chose Node 22.13+ within the 22.x line, loopback binding by default, and native Node environment loading. Constrained Vitest's Vite dependency to 7.x after npm 10.9.2 hit a peer-resolution error.

### Verification

- Ran on Node 22.17.1 and npm 10.9.2.
- `npm run typecheck`, `npm run lint`, `npm run format:check`, and `npm run build` passed.
- `npm test` passed five Supertest checks covering liveness, security and request ID headers, CORS allowlisting, unknown routes, and malformed JSON.
- `npm run worker` logged its placeholder event and exited successfully.
- A loopback smoke test of `dist/server.js` returned HTTP 200 with `{"status":"ok"}`. An invalid port caused startup to exit with status 1.
- npm reported zero vulnerabilities during dependency installation.

### Pending

No remaining Phase 0 blockers.

## Phase 1 ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â Implemented (2026-12-13)

- Added the version-controlled PostgreSQL migration covering staff, customers and consent, targeting, templates, campaigns, conversations, handoffs, messages, leads, follow-ups, jobs, memory, business knowledge, and webhook events.
- Enabled RLS on all Phase 1 tables and replaced default table grants. Staff can read only their own active profile. Trusted database administrators provision staff roles. Operational service-role grants are explicit and consent and lead activity records are append-only for that role.
- Added Supabase Auth bearer verification, request-scoped profile lookup with a publishable key and caller JWT, staff role middleware, and the protected `/api/v1/auth/me` and `/api/v1/admin/access` endpoints. Disabled SDK automatic retries for the staff profile lookup to return dependency failures promptly.
- Added an idempotent local seed with two fictional customers and no outreach grants, plus schema and setup documentation in `docs/database.md`.

### Verification

- `npm run typecheck`, `npm run lint`, `npm test`, `npm run format:check`, and `npm run build` passed on Node 22.17.1. Vitest passed all 17 tests in two files. The auth suite used mocked Supabase HTTP responses.
- Applied the migration in PGlite with synthetic Supabase roles and Auth functions. Replayed the seed twice, verified the two test customers and absence of consent grants, and ran the transactional assertions in `supabase/tests/phase1.sql`. RLS, privilege limits, opt-out ordering, data integrity, and job and webhook deduplication checks passed.

### Pending

- End-to-end verification against a running Supabase stack remains pending. The Docker engine was unavailable and no hosted Supabase instance was used. The database guide documents local setup and how to rerun the SQL assertions.
- Phase 2 followed with customer management, CSV import, segmentation, and consent workflows.

## Phase 2 ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â Implemented (2026-12-13)

- Added protected customer create, list, detail, replace, and archive APIs, with pagination, search, status, tag, segment, interest, and effective consent filters plus sortable results.
- Added E.164 phone normalization, duplicate detection, CSV import with file-wide validation, customer tags, static segment membership, preferences, interests, and paginated customer activity.
- Added explicit consent grant and opt-out events with source and evidence reference. Imported customers receive no consent event. Agents can record opt-outs; admins control customer edits, imports, segments, and consent grants.
- Added a versioned migration with customer preference and activity tables, indexes, restricted grants, and transactional customer, consent, segment, archive, and listing functions. The backend uses a server-only Supabase secret key for customer data after staff authorization.
- Documented endpoints, examples, import format, access roles, and error responses in `docs/customers.md`.

### Verification

- `npm run typecheck`, `npm run lint`, `npm test`, and `npm run build` passed. Vitest passed 26 tests across three files, including customer authorization, phone normalization, CSV validation, import duplicate handling, and consent behavior.
- `npm run format:check` passed after formatting the edited files.
- Applied the Phase 1 and 2 migrations to disposable embedded PostgreSQL and ran `supabase/tests/phase2.sql`. It passed customer save and archive, duplicate phone, tag, segment and interest filtering, opt-out state, activity history, and direct access denial assertions.

### Pending

- A running Supabase stack remains unavailable locally, so the new routes have mocked repository tests and the migrations have embedded PostgreSQL verification. Live Supabase Auth and PostgREST integration remains unverified.
- Phase 3 followed with official WhatsApp integration and webhooks.

## Phase 3 ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â Implemented (2026-12-13)

- Added an isolated Meta Graph API client for template retrieval, approved template sends, and text sends, plus a mock client. The Graph API version is configurable. Mock mode is the default and live mode requires an explicit enable flag and Meta credentials.
- Added public Meta webhook verification and signed POST intake. Signature verification uses the original request bytes before parsing. Valid events are normalized and persisted with PostgreSQL jobs before HTTP 200 acknowledgment.
- Replaced the worker placeholder with a separate PostgreSQL job consumer. Transactional SQL functions claim leased jobs, persist inbound customers and messages, apply sent/delivered/read/failed states, deduplicate replayed events, and retry missing outbound linkages with bounded backoff. Exact STOP, UNSUBSCRIBE, and OPT OUT inbound text creates a revocation event.
- Added centralized outbound reservation checks for active customers, effective consent, mock/live customer eligibility, approved templates, and the inbound 24-hour window for text. Persisted send keys and request fingerprints prevent duplicate or conflicting sends.
- Documented Meta configuration, routes, worker behavior, mock mode, and verification in `docs/whatsapp.md`.

### Verification

- `npm run typecheck`, `npm run lint`, `npm test`, `npm run format:check`, and `npm run build` passed. Vitest passed 37 tests across four files, including mocked Graph API, signed webhook, authorization, idempotency, template, and error handling cases.
- Applied Phases 1ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Å“3 migrations in disposable embedded PostgreSQL and ran `supabase/tests/phase3.sql`. It passed consent, service-window, approved-template, idempotency, webhook deduplication, inbound message and unknown customer persistence, STOP opt-out, delayed provider-ID linkage, and out-of-order status assertions.
- No real WhatsApp API request or customer message was sent.

### Pending

- Live Supabase Auth/PostgREST and Meta integration remain unverified because no local Supabase stack or live Meta test configuration was used. Run the documented local integration workflow before activating live mode.
- At Phase 3 completion, Phase 4 was next.

## Phase 4 ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â Implemented (2026-12-13)

- Added admin-only campaign create, list, detail, update, draft deletion, preview, dry-run, scheduling, pause, resume, cancellation, and paginated recipient tracking APIs. Campaigns select an active static segment and approved marketing template with validated numbered parameter mappings.
- Added a versioned PostgreSQL migration that snapshots scheduled segment members, creates one durable job per recipient, atomically claims due work with `FOR UPDATE SKIP LOCKED`, uses lease tokens and recovery, and persists bounded exponential retry state and permanent failures. Unique job and send keys prevent duplicate dispatch.
- Added a separate worker dispatch path using the official WhatsApp client. The reservation transaction rechecks campaign status, customer mode and status, latest effective consent, template approval, a configurable per-customer cooldown, and a configurable global UTC-day outbound cap. Excess jobs defer to the next day. Ambiguous Meta outcomes are tracked as uncertain without automatic resend.
- Documented the endpoints, policies, worker behavior, and verification in `docs/campaigns.md`. The configured default cap is 1000 reservations per UTC day; the planned 450ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Å“500 eligible recipients are not hardcoded.

### Verification

- `npm run typecheck`, `npm run lint`, `npm test`, `npm run format:check`, and `npm run build` passed in `backend`. Vitest passed 43 tests across five files, including admin access, campaign input, a simulated 500-recipient API flow, mocked template sends, ambiguous failures, and policy skips.
- `npm run test:phase4` passed from the repository root. It applied Phases 1ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Å“4 migrations to disposable embedded PostgreSQL and ran transactional assertions over 500 synthetic recipients, including scheduling, late opt-out, uncertain outcome, daily cap, retry backoff, pause, cancellation, and draft-only deletion.
- No real WhatsApp API request or customer message was sent.

### Pending

- Live Supabase Auth/PostgREST and Meta integration remain unverified without a running Supabase stack and authorized Meta test configuration. Verify the live configuration, business sending limits, and timezone policy before any real outreach.
- At Phase 4 completion, Phase 5 was next.

## Phase 5 ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â Implemented (2026-12-13)

- Added protected conversation inbox filters, conversation and customer message history, unread counts and read acknowledgement, agent assignment, manual replies, open/closed status, human takeover, and return to automation. The migration backfills existing unread conversations. New inbound messages atomically increment unread state, reopen closed conversations, and advance an optimistic version.
- Added PostgreSQL state functions with row locks, expected-version checks, active-staff and assignment checks, handoff records, and deterministic transitions. An automated outbound trigger rejects sends during human takeover; campaign dispatch skips human-owned conversations. Manual replies reuse WhatsApp consent, mode, service-window, and idempotency policy checks and preserve uncertain outcomes without automatic resend.
- Added lead creation, filtered worklists, assignment, purchase-intent changes, notes, an activity timeline, and deterministic new ÃƒÂ¢Ã¢â‚¬Â Ã¢â‚¬â„¢ contacted ÃƒÂ¢Ã¢â‚¬Â Ã¢â‚¬â„¢ qualified ÃƒÂ¢Ã¢â‚¬Â Ã¢â‚¬â„¢ converted or lost lifecycle transitions. Conversion and lost reasons and timestamps are recorded. Added due-date follow-up creation, rescheduling, cancellation, completion, and worklist filtering; Phase 5 follow-ups do not send automatically.
- Documented routes, roles, state rules, and verification in `docs/conversations-crm.md`. No Gemini integration was added.

### Verification

- `npm run typecheck`, `npm run lint`, `npm test`, `npm run format:check`, and `npm run build` passed in `backend`. Vitest passed 49 tests across six files, including conversation authorization and validation, manual reply idempotency and uncertain Meta outcomes, lead loss validation, and follow-up APIs.
- `npm run test:phase5` passed from the repository root. It applied Phases 1ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Å“5 migrations to disposable embedded PostgreSQL and verified pre-existing unread backfill, new unread tracking, stale-version conflicts, takeover blocking for direct automated messages and campaigns, manual replies, closed-conversation rejection and inbound reopening, lead conversion and loss, activity records, and follow-up rescheduling and cancellation.
- No real WhatsApp API request or customer message was sent.

### Pending

- Live Supabase Auth/PostgREST and Meta integration remain unverified without a running Supabase stack and authorized Meta test configuration. Confirm assignment scope, lead lifecycle, and follow-up business timing with the business before live use.
- At Phase 5 completion, Phase 6 was next.

## Phase 6 ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â Implemented (2026-12-13)

- Added the official `@google/genai` SDK behind an isolated, mockable JSON client. Model and timeout are configured through `GEMINI_MODEL` and `GEMINI_TIMEOUT_MS`; a server-only `GEMINI_API_KEY` enables protected AI routes. The client requests JSON schema output, bounds response size and request time, disables SDK retries, and maps rate limits, timeouts, malformed responses, and provider failures to stable errors.
- Added staff-triggered intent classification, grounded reply drafts, conversation summaries, structured customer-information extraction, and lead qualification suggestions. English, Hindi, and Hinglish are supported. The service uses recent persisted conversation context, treats customer text as untrusted data, validates every output with Zod, checks message and article evidence IDs, and requires verified article citations for factual drafts. Unsupported URLs and numeric claims are rejected. Drafts are labelled as automated and require human review.
- Added an admin-only knowledge module with draft create and edit, explicit verification, archive, version checks, and verified-only retrieval. Editing a verified article revokes verification. Added a versioned SQL migration and documentation in `docs/ai.md`.
- Gemini has no database-write or WhatsApp-send capability. AI qualification results are advisory and checked against deterministic evidence and lead-state rules; no AI recommendation is executed in Phase 6.

### Verification

- `npm run typecheck`, `npm run lint`, `npm test`, `npm run format:check`, and `npm run build` passed in `backend`. Vitest passed 64 tests across eight files. Mock cases covered English, Hindi, Hinglish, prompt-injection content handling, missing knowledge, unsupported citations and claims, structured outputs, provider timeouts and rate limits, authorization, and knowledge management routes.
- `npm run test:phase6` passed from the repository root. It applied Phases 1ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Å“6 migrations in disposable embedded PostgreSQL and verified admin-only article management, verification, edit invalidation, stale-version rejection, and archive behavior.
- No live Gemini API request or WhatsApp customer message was sent.

### Pending

- Live Gemini, Supabase Auth/PostgREST, and Meta integration remain unverified. Confirm business knowledge ownership, AI data-processing authorization, and the selected model before production use. Citation checks and human review remain necessary because they do not prove every generated sentence is correct.
- Phase 7 is the next phase; work stopped after Phase 6.

## Phase 7 ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â Implemented (2026-12-13)

- Added a customer memory module for explicit interests, preferences, requirements, budgets, commitments, requested follow-up times, relevant interactions, and conversation summaries. Memories retain source message references, and response generation receives only recent messages and relevant memory items. Extended Gemini extraction and classification for these engagement cases, while keeping confidence advisory and customer content untrusted.
- Added protected engagement APIs to process the latest inbound message, refresh memory, and inspect decision reasons and source-backed memories. The next-best-action engine produces reply, clarification, follow-up, human handoff, or no action. Deterministic policy checks handle consent, opt-outs, customer mode, human takeover, complaints, sensitive requests, unsupported queries, frequency caps, cooldowns, and missing or conflicting knowledge. Reply and clarification text remains a staff-reviewed draft; the model does not send messages or write to the database.
- Added versioned PostgreSQL records for idempotent decisions and source-backed memory. Decision application locks the conversation and rejects stale versions or a changed latest inbound message. Human handoff writes a concise summary and switches automation to human mode. Explicit future customer times create unique follow-up jobs using an approved utility template. New customer messages, opt-outs, human takeover, and terminal lead states cancel pending engagement follow-ups.
- Extended the separate worker with leased follow-up jobs, atomic claims, bounded exponential retries, permanent failure state, duplicate-resistant send reservations, and no automatic resend after ambiguous Meta results. Dispatch rechecks effective consent, customer and conversation state, template approval and business account, newer replies, cooldown, per-customer daily cap, and shared UTC-day cap. Approved utility templates are used even outside the 24-hour service window. Added optional campaign relevance topics and suppression of irrelevant recipients and unresolved complaints, including preview counts.
- Added `docs/engagement.md`, Phase 7 environment settings, and updated `CONTEXT.md`. Mock mode remains restricted to test customers; live engagement has its own explicit enable flag.

### Verification

- `npm run typecheck`, `npm run lint`, `npm test`, `npm run format:check`, and `npm run build` passed in `backend`. Vitest passed 82 tests across 10 files, including a complete mocked Gemini-to-WhatsApp follow-up journey, authorization, multilingual clarification, handoff, opt-out, cooldown, source-backed memory, and uncertain sends.
- `npm run test:phase7` passed from the repository root after applying Phases 1ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Å“7 to disposable embedded PostgreSQL. It verified handoff idempotency, no-consent human handoff, follow-up scheduling and send reservation, template sending outside the service window, cancellation after a customer reply or human takeover, late opt-out suppression, lease recovery, per-customer cap, retry backoff, permanent failure tracking, and irrelevant campaign preview and dispatch suppression.
- No real Gemini request or WhatsApp customer message was sent.

### Pending

- Live Supabase Auth/PostgREST, Gemini, and Meta integration remain unverified without a running service stack and authorized test configuration. Before live use, verify the selected utility template and its parameters, customer contact timezone and hours, consent evidence, business knowledge, provider limits, and handoff ownership.
- Phase 8 is next; work stopped after Phase 7.

## Phase 7.5A ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â Implemented (2026-12-16)

- Added conservative deterministic English, Hindi and Hinglish classification for explicit global opt-outs, marketing-only opt-outs, and ambiguous communication requests. Signed webhook intake persists the classification in the deduplicated event; a forward-only migration applies a global consent revocation or marketing restriction in the same transaction as the inbound message. The revocation has a customer-scoped source-message reference. Exact keyword handling and prior consent events remain intact.
- Added durable marketing opt-out/hold records with source evidence, active/resolved state, and admin-only audited resolution. Staff can list restrictions; only admins can resolve one with a reason. Active restrictions block marketing-template message reservations in PostgreSQL and are reflected in campaign preview and dispatch. Existing global consent checks still govern direct sends, manual replies, campaigns and follow-ups; a global revocation cancels pending engagement follow-ups.
- Updated engagement policy to use the deterministic classifier. Marketing-only restrictions retain existing permitted utility/text support. No automatic engagement job, autonomous reply, lead automation, hosted migration, or live send was added.

### Verification

- `npm test` passed **115 tests in 11 files**. `npm run typecheck`, `npm run lint`, and `npm run build` passed in `backend`.
- `npm run test:phase4`, `test:phase5`, `test:phase6`, `test:phase7`, and the new `test:phase7-5a` passed against disposable embedded PostgreSQL. The new suite applied migrations 1ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Å“7 plus `20261216000100_durable_communication_restrictions.sql` and asserted source-linked revocation, idempotency, support/marketing separation, staff resolution, database privileges, campaign suppression after scheduling, and pending follow-up cancellation.
- A scoped Prettier check of all changed backend files passed. The required repository-wide `npm run format:check` **failed** because the already tracked, unchanged `backend/ai_fixtures_05a7e613.json` is not Prettier-formatted. That fixture was outside this batch and was left untouched.
- `git diff --check` completed without whitespace errors. No hosted database record or migration was changed; no live WhatsApp request, commit, or push was made.

### Remaining limitations

- Phrase matching is intentionally narrow. Unrecognized or complex opt-out language requires staff review and manual consent action. The full cooldown, timezone, contact-hour and frequency policy belongs to Phase 7.5C.
- Live Supabase/Meta behavior and true multi-connection concurrency were not verified in this batch. An outbound request already past reservation can remain in flight when a new restriction is processed; operators must reconcile its outcome rather than resend automatically.

## Phase 7.5B ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â Implemented (2026-12-16)

- Added forward-only migration `20261216000200_automatic_inbound_engagement.sql`. A new inbound message creates one source-linked `engagement_process` job in the same transaction as webhook completion and Phase 7.5A consent handling when `ENGAGEMENT_AUTO_PROCESS_ENABLED=true`. Replays, status events, and outbound messages create no job. The flag defaults to false, affects job creation only, and does not backfill historical messages or discard queued work.
- Extended the worker to poll webhook, engagement, campaign, and follow-up work in rotation. Engagement jobs have five attempts, a 180-second renewable lease, bounded retries, expiry recovery, and stale lease-token rejection. Queued older conversation jobs are cancelled on new inbound; a running older job cannot apply after the latest-inbound or conversation-version check. A decision already applied by a manual request or a previous worker attempt is recognized without duplicate effects.
- The worker calls the existing engagement service through a job-bound internal context. Existing policy, memory extraction, drafts, handoffs, and follow-up scheduling are reused. Archived and wrong-mode customers are gated before AI and again in the job decision RPC. Generated replies and clarifications remain drafts; no autonomous text send was added. Updated worker, WhatsApp, engagement, and configuration documentation.

### Verification

- Backend `npm test` passed **121 tests across 12 files**. `npm run typecheck`, `npm run lint`, and `npm run build` passed. A scoped Prettier check of changed backend files passed.
- Root `npm run test:phase4`, `test:phase5`, `test:phase6`, `test:phase7`, `test:phase7-5a`, and `test:phase7-5b` passed against disposable embedded PostgreSQL. The new suite applied migrations 1ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Å“7, 7.5A, and 7.5B and asserted inbound job creation and replay handling, flag behaviour, source attribution, opt-out ordering, lease recovery, stale tokens, supersession, automatic decision application, crash recovery, and retry exhaustion.
- Repository-wide `npm run format:check` failed solely on the unchanged tracked `backend/ai_fixtures_05a7e613.json` fixture. `git diff --check` passed. No hosted database migration or record, live WhatsApp send, commit, or push was performed.

### Remaining limitations

- Embedded PostgreSQL and mocked provider tests do not establish hosted Supabase behaviour or true multi-connection concurrency. The worker needs Gemini configuration to drain queued engagement jobs. Automatic text replies and unified contact policy remain outside Phase 7.5B.

## Phase 7.5C ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â Implemented (2026-12-16)

- Added forward-only `20261216000300_unified_communication_policy.sql`. A shared PostgreSQL evaluator returns allowed, deferred, or blocked with stable reason codes. A final outbound-message trigger derives trusted purpose and enforces eligibility atomically for direct sends, manual replies, campaigns, and automated follow-ups. Direct sends use an account-aware reservation function; service-role access to bypassable legacy reservation/preview functions was removed. The existing API error codes remain, with known policy reasons in `error.details`.
- Extended `customer_preferences` with validated timezone, permitted weekdays, contact window, and staff/time evidence. Admin-only preference updates record before/after customer activity; staff can read effective defaults. The database policy settings default to Asia/Kolkata, 09:00ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Å“20:00, all days, 24-hour proactive cooldown, three customer reservations per rolling day, and separate 1,000-per-UTC-day proactive and operational caps. Mock/live daily counts are separate; uncertain reservations remain counted. Prior worker environment counters remain accepted for compatibility and engagement planning, while the database settings now govern dispatch.
- Campaign and follow-up workers use policy preflight wrappers. Temporary contact-hour, cooldown, frequency, or capacity restrictions requeue without consuming an attempt and retain original scheduling timestamps. Deferrals are bounded to 30 days; terminal outcomes retain reason codes. Campaign preview/dry-run remain read-only and add deferred/blocked counts. Automatic inbound engagement and staff-reviewed drafts remain unchanged; no autonomous reply sending was added. The applicability matrix, defaults, semantics, and limitations are in `docs/communication-policy.md`.

### Verification

- Backend `npm test` passed **123 tests across 12 files**. `npm run typecheck`, `npm run lint`, `npm run format:check`, and `npm run build` passed.
- `npm run test:phase4`, `test:phase5`, `test:phase6`, `test:phase7`, `test:phase7-5a`, `test:phase7-5b`, and `test:phase7-5c` passed using disposable embedded PostgreSQL. The new suite applied migrations 1ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Å“7 plus 7.5A/B/C and asserted timezone/default validation, local-day and DST boundaries, consent/marketing/takeover rules, reactive support, cross-path cooldown, frequency/capacity, read-only preview, job deferral and revalidation, retry-free scheduling, bounded deferral, SQL privileges, and reservation idempotency.
- `git diff --check` passed. No hosted migration or data record was changed; no live provider call, commit, or push was performed.

### Remaining limitations

- Embedded PostgreSQL does not prove hosted Supabase behaviour or true multi-connection contention. Human-authored free text cannot be semantically proven non-promotional by the policy; assignment and staff responsibility remain necessary. An already submitted provider request cannot be recalled after a later consent change. Business policy defaults and caps require an administrator/database change rather than an environment-only edit.

## Phase 9 Part 1 ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â implementation incomplete (2026-12-16)

- Created the separate React/Vite/TypeScript frontend scaffold, warm glass CSS theme, local background, Manrope styling, responsive shell, role-aware routes and clearly labelled Part 2/3 placeholders.
- Added Supabase email/password login, session restoration, `/auth/me` profile lookup, protected routes, logout and private query-cache clearing on account changes. Added a typed bearer-token API client and admin overview calling analytics overview, trends and campaign list in mock scope with Asia/Kolkata date boundaries.
- Inspected the relevant Stitch desktop overview and login HTML, design-system document and original 21st.dev source. No PNG was required. The external reference image was not used because its license was not verified.
- Verification: `git diff --check` passed. `npm install --offline` failed with ENOTCACHED for Manrope; the online install stalled and was cancelled. Typecheck, lint, format check, tests and build were attempted but could not start because package binaries are unavailable. No browser smoke check could run. No backend changes, live integrations, deployment, commit or push. Part 2 was not started.
- Remaining Part 1 work: install dependencies when registry access works; fix any compile or lint findings, add focused automated tests, verify the layout at target widths, and finish fidelity/interaction review. Do not mark Part 1 complete until these pass.

## Phase 9 Part 1 ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â automated verification completed (2026-12-16)

- Repaired incomplete local dependencies; fixed Vite environment typing, dashboard query-data narrowing, formatting, and generated-output lint scope. Added focused tests for signed-out, loading, agent-forbidden and profile-error states; authenticated API headers, query parameters and 403 errors; and dashboard loading, error, empty and backend-value rendering.
- Final frontend checks passed: `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm test` (9 tests in 1 file), `npm run build` (2,107 modules transformed), and `git diff --check`. The build warned about an approximately 1,010 kB JavaScript bundle.
- Browser automation failed to initialize; no local Playwright or Puppeteer package was available. Responsive screenshot comparison and authenticated dashboard visual review remain unverified. No authentication was bypassed and no backend data was fabricated.
- Visual deviations: a local CSS gradient replaces the unverified reference photograph; the login illustration and dashboard panels are simplified; attention cards identify later-phase work instead of presenting unsupported data. Part 2 was not started. No backend changes, deployment, commit or push.

## Phase 9 Part 1 ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â dashboard and shared design refinement (2026-12-16)

- Applied the finalized Stitch overview and original 21st.dev glass tokens to the existing shell and dashboard: layered CSS background, translucent frame and cards, compact spacing, teal outreach feature card, expanded desktop navigation, distinct module icons, collapsed tooltips, sticky top navigation, refined profile menu, and responsive mobile navigation. Removed the duplicate workspace label and non-operational search/notification controls. Retained the visible mock/demo indicator.
- Replaced the misleading ÃƒÂ¢Ã¢â€šÂ¬Ã…â€œDaily outreachÃƒÂ¢Ã¢â€šÂ¬Ã‚Â title with period outreach and clarified the selected date range. Added compact KPI accents, styled Recharts bars and tooltip, independent campaign/automation comparisons, lead status bars, semantic campaign statuses, supported response-rate column, and clearer attention counts and placeholders. No capacity target, fabricated trend, funnel conversion, or sample backend value was introduced.
- Analytics review: frontend overview mappings match the Phase 8 payload. Targeted recipients count distinct campaign customers by recipient creation time; reservations count all outbound message rows by reservation time, so 512 reserved alongside 509 targeted is possible. Accepted and delivered use separate evidence timestamps. The 15 responders count all unique inbound customers in the period; campaign response rate counts attributed replies against a targeted recipient cohort, so 0.0% can coexist with 15. The historical 500 Recipient Scalability Test's zero accepted messages could reflect absent provider acceptance evidence or historical records; hosted rows were not inspected, so its root cause remains unverified. No confirmed backend defect, hosted data change, or analytics definition change.
- Verification: final frontend typecheck, lint, format check, all 9 tests, and production build passed. `git diff --check` passed. Browser automation could not initialize because the local Windows sandbox helper failed, so authenticated visual and responsive review remains unverified. The build still reports an approximately 1,019 kB JavaScript chunk. Part 2/3 were not started; no deployment, commit, push, or live send.

## Phase 9 Part 1 ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â collapsed sidebar tooltip fix (2026-12-16)

- Found that the collapsed tooltip was an absolutely positioned child of the vertically scrollable sidebar. Its rightward offset extended the scroll width; the rail clipped the tooltip and exposed horizontal scrolling that could displace icons.
- Rendered the tooltip in a React portal attached to `document.body`, positioned from the navigation link's viewport bounds and updated on captured scroll and resize. Hover and keyboard focus both reveal it. Expanded and mobile navigation keep their visible labels without a tooltip. The rail retains vertical scrolling and now has no horizontal overflow. No dependency or backend change.
- Verification: frontend `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm test` (9 tests), and `npm run build` passed. `git diff --check` passed. The existing large bundle warning remains. Browser visual interaction could not be checked because the Windows sandbox browser helper remains unavailable. No commit or push.
## Phase 10C ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â autonomous engagement failure investigation (2026-12-17)

- The engagement decision catches failures from extraction, memory persistence, classification, and drafting and records each as `AI_UNAVAILABLE`. Provider JSON parsing and Zod/evidence validation can also enter this catch. Thus the reason does not prove a Gemini outage. Handoff summary runs afterward; its success does not establish which prior operation failed. Multiple sequential Gemini calls can independently hit rate limits or timeouts. The API and worker use the same environment parser, model, key and timeout inputs; process deployment values were not inspected.
- Historical operation/status/duration were not persisted, and no relevant production logs were available locally. Added sanitized decision-boundary diagnostics for operation, category, provider status and elapsed duration, plus provider HTTP status preservation. Human handoff and policy gates are unchanged. No hosted reads or writes, external requests, messages, environment edits or commit occurred.
- Verification: backend typecheck, lint, focused engagement tests (20 passed), and build passed. `git diff --check` passed.
## Phase 10C ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â Gemini reliability hardening (2026-12-17)

- Added shared Gemini transient retries (three total attempts) for 408, 503, 504, 529, temporary 429 and network/timeout failures. SDK retries remain disabled. Added a 90-second per-operation deadline, changed the default per-attempt timeout to 30 seconds, and logged sanitized operation, model, attempt, category, status and duration. Optional extraction failure now retains existing memory and continues to essential classification/drafting; essential failures retain human handoff.
- Engagement jobs retain a 180-second renewable lease with 30-second renewal, and decision application still checks the lease token, conversation version and latest inbound source. No migration, hosted change, live provider request, message, environment value change, commit or push.
- Verification: backend typecheck, lint, 161 tests across 21 files, format check and build passed. Retry-After support and an aggregate engagement deadline remained outstanding at this point.

## Phase 10C ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â Gemini reliability completion (2026-12-17)

- Added valid Retry-After delay-seconds and HTTP-date handling, bounded by the shared client's remaining 90-second operation budget. Added `ENGAGEMENT_AI_PIPELINE_TIMEOUT_MS` (default 120 seconds, range 30ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Å“150 seconds), propagated through sequential engagement AI operations and retries. Classification runs first; optional extraction receives a short budget or is skipped when time is limited. Essential expiry safely hands off.
- Lease renewal failure aborts in-flight AI and blocks decision application. A fresh snapshot before application checks source, version, consent, takeover and customer/conversation state; SQL still enforces lease, source, version and dispatch policy in transactions. Added mocked, clock-controlled regression tests for retry delays, deadline, extraction fallback, state changes, lease renewal/loss and duplicate suppression.
- Verification: backend typecheck, lint, 172 tests across 21 files, format check and build passed using mocked providers. `git diff --check` passed. No actual environment values, hosted records, migration, external request, message, commit or push changed. Remaining limitation: a provider SDK error can expose Retry-After only when it retains response headers; the client cannot honor a header the SDK discards. The deadline bounds AI and enrichment work; database safety writes may complete afterward.
## Phase 10D.2 ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â Campaign account compatibility fix (2026-12-17)

- Added a fail-closed worker identity lookup for outbound reservations. Campaign dispatch verifies the prepared phone, conversation phone, persisted campaign phone/account, and template account against the current worker configuration. Automated follow-ups verify the prepared and conversation phone plus template account. Autonomous text replies verify the prepared and conversation phone. Existing mock/live checks remain first; a mismatch finalizes with `DISPATCH_ACCOUNT_MISMATCH` before any provider request and without false acceptance or automatic retry. Existing recurring generation already checks approved marketing template ownership against the current account and creates occurrences using the current worker phone/account; no migration was needed.
- Added mocked regressions for old-phone campaign, follow-up, and autonomous reservations, an old-account campaign with a matching phone, and a compatible campaign send. No hosted records, environment values, campaign states, live messages, commit, or push changed.

### Verification

- Backend typecheck, lint, format check, build, and full tests passed. Final full suite: 204 tests in 22 files with `--maxWorkers=2`. The initial concurrent full run had five unrelated HTTP test timeouts under heavy process load; the sequential rerun passed.
- `npm run test:phase4` passed. The broader `node supabase/tests/run-phase7-5ijk.mjs` runner applied migrations through Phase 7.5I/J but stopped at an existing engagement lease assertion (`job_lease_lost`) in its K assertions; this change includes no SQL. Hosted behavior and in-flight provider requests remain unverified.
## Phase 7.5 I/J/K embedded regression investigation (2026-12-17)

- Root cause was a pre-existing synthetic fixture timing issue, not the Phase 10D.2 worker change. `phase7-5k.sql` processed two inbound webhooks in one transaction. Their `messages.created_at` values therefore tied at transaction `now()`, and the latest-inbound query broke the tie by random UUID. When the second message sorted below the first, its new engagement job was cancelled as `SUPERSEDED`; the fixture then passed a null claim into the unchanged lease-validated decision RPC and received `job_lease_lost`.
- Split the two webhook journeys into separate fixture transactions, with a short delay to account for PGlite timestamp resolution. Assert that the claimed second job belongs to the second inbound source before applying its decision. No lease, account, idempotency, communication-policy, or production SQL code changed.
- Verification: the complete `node supabase/tests/run-phase7-5ijk.mjs` suite passed three consecutive runs. Backend typecheck, lint, format check, build, and all 204 tests in 22 files passed (`--maxWorkers=2`). No hosted data, live message, commit, or push.

## Inbox runtime rendering crash correction (2026-12-18)

- Root cause: `/conversations/:id/messages` returns `message_snapshots.rendered_content` as JSONB. Text snapshots contain `{text: ...}` and template snapshots contain arrays of resolved `{type, text}` components. The repository passes this value through as `rendered_content`; Inbox incorrectly typed it as `string | null` and rendered it directly in a `<p>`, so loading a populated template snapshot crashed React and blanked the route.
- Added a shared defensive history-content formatter that displays body text, text snapshots, resolved template text and button labels, with safe fallbacks for missing or malformed values. Inbox uses it for every message. Added an Inbox route error boundary with Retry while retaining the shell and navigation. No backend, schema, dispatch, policy, hosted data, environment, or provider changes.
- Verification: frontend typecheck, lint, format check, 29 tests across 7 files, production build, and `git diff --check` passed. Build retains an existing large-chunk warning. No authenticated browser smoke test was performed; live API shape was established from the repository contract and snapshot migration. Phase 10D.3 remains pending.
## Phase 10E.1 ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â Final frontend functional and UX audit (2026-12-18)

- Completed a source-level review of every implemented frontend route, the corresponding backend routes/repositories and API documentation, and the original `docs/design/` references. Findings and consolidated implementation batches are in `docs/FRONTEND_READINESS_AUDIT.md`.
- Confirmed source-level demonstration blockers: campaign detail analytics limits evidence to the first 24 hours after creation; Dashboard uses mock scope and campaign/analytics pages default to mock even in restricted-live mode; Inbox lacks automatic refresh. Confirmed usability gaps include a composer inside the scrolling pane, raw UUID fields and JSON output, implicit timezone handling, and uneven route error recovery.
- The previously reported campaign recipient-list error was traced to the `/campaigns/:id/recipients` PostgREST embed and frontend singular-message assumption. Its exact hosted failure cause remains unverified without the hosted response/schema. Phase 10D.1 live follow-up delivery remains unverified pending Meta utility template approval.
- Verification: static source and contract inspection only; `git diff --check` passed. No authenticated browser, hosted record inspection, tests, build, live send, backend code, migration, environment, hosted data, commit, or push was performed. Implementation has not started.

## Phase 10E.2 frontend functional correctness

Implemented explicit recipient message shaping and frontend validation, campaign cohort reporting periods, runtime-mode scope defaults and session selection, and visible-tab Inbox polling with draft and scroll preservation. Backend typecheck, lint, format check, 204 tests and build passed. Frontend typecheck, lint, format check, 32 tests and build passed; the production build retains an existing chunk-size warning. `git diff --check` passed. No SQL changed, so embedded PostgreSQL regressions were not required. Hosted read-only recipient verification was unavailable without an authorized staff access token; the hosted error cause is unconfirmed. Browser polling and scroll behavior remain unverified in an authenticated live session. No hosted records were changed.

## Phase 10E.3 business workflow ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â in progress

- Phase 10E.3B continuation: added an authenticated paged active-staff directory returning only user ID, display name, and role. Reusable customer, staff, lead, and segment selectors serve Inbox and CRM filters and forms; lead options are scoped to the selected customer. Customer import and preference results are structured, and consent and marketing restrictions are explained separately. CRM mutations invalidate dependent views. No SQL migration was added. Frontend and backend typecheck, lint, format checks, full tests (35 frontend, 204 backend), and builds passed. The added staff lookup tests passed (2 tests); `git diff --check` passed after documentation cleanup. Embedded DB tests were not run because database behavior did not change. Lead customer names, source evidence, and worker delivery evidence remain unavailable from current list contracts. Authenticated UI review was not performed. No hosted data, live message, commit, or push.

- Anchored the Inbox conversation header and manual reply composer by making message history the scroll region, including the mobile conversation view. Kept existing polling, draft preservation, and uncertain submission behavior. AI results now show available fields as structured advisory content; copying a generated draft into the composer is explicit and does not dispatch it. Lead qualification uses the same presentation.
- Replaced raw campaign template component JSON with a readable preview, approval metadata, a parameter example, and an unsupported component warning. Corrected the campaign `datetime-local` minimum for the browser's timezone.
- Added focused presentation and timezone tests. Frontend typecheck, lint, format check, all 35 tests in 9 files, and production build passed (existing large-chunk warning). Backend typecheck, lint, format check, all 204 tests in 22 files, and build passed. `git diff --check` passed. No database behavior changed, so embedded PostgreSQL tests were not run. No backend contract, SQL, hosted data, environment value, or live message changed. Customer/staff/lead selectors, remaining business workflows, broader regressions, and authenticated visual verification are still pending; Phase 10E.3 is incomplete. Phase 10E.4 has not started.


## Phase 10E.3B continuation ? CRM evidence and execution visibility (2026-12-18)

- Lead and follow-up lists resolve customer and assigned staff names. Lead detail links the customer and source conversation, shows source-backed purchase messages and engagement decisions, and presents lifecycle activity. Follow-up rows distinguish CRM task status from persisted job state and outbound submission, acceptance, delivery, read and failure timestamps. Missing execution or delivery records are explicitly unavailable; task completion does not assert delivery. Added authenticated, bounded read endpoints. No SQL migration or hosted data change.
- Focused selector pagination, selected-value and customer-scoping regressions and task-versus-delivery presentation regressions added. Existing selector, assignment and invalidation behavior was preserved. Authenticated visual, keyboard and responsive review is deferred to Phase 10E.4; live automated follow-up verification remains postponed.
- Verification: frontend typecheck, lint, format check, 39 tests in 11 files, and build passed; backend typecheck, lint, format check, 206 tests in 23 files, and build passed. `git diff --check` passed. No embedded SQL tests were run because database behavior did not change. No hosted data, environment values, live messages, migration application, commit, or push.

## Phase 10E.3C Ã¢â‚¬â€ final business workflow refinements (2026-12-18)

- Campaigns now separate current eligibility from historical recipient outcomes, show business labels with optional codes, and link segment/customer records where names are available. Recurring history links to generated campaigns and displays configured-timezone scheduled, started and finished times. Customer segment filtering uses names; membership updates continue to submit the full selected set. Operations replaces raw queue JSON with bounded diagnostics and retains evidence-backed uncertain reconciliation without resend. Settings explains policy fields and preserves the loaded version through conflicts, offering refresh and review. Knowledge shows source and grounding status beside lifecycle controls.
- Existing API contracts were reused. No backend changes, SQL migrations, hosted data or environment updates, live messages, commit, or push were made in this phase. Live automated follow-up verification and authenticated visual review remain pending.
- Verification: frontend typecheck, lint, format check, 41 tests in 12 files passed; backend typecheck, lint, format check, 206 tests in 23 files, and build passed. Frontend production build and git diff --check passed (existing chunk-size warning).

## Phase 10E.4 final frontend reliability (2026-12-18)
- Added focused response validation, shell-preserving route recovery, bounded dialog/table layout, and dependency chunk separation. See docs/FRONTEND_FINAL_VERIFICATION.md for verification and limitations. No SQL migration or hosted mutation.
## Dashboard data consistency audit (2026-12-18)

- Confirmed and corrected the hardcoded mock caption when live scope is selected. The analytics request already sends the selected scope and SQL enforces `send_mode` plus customer test status.
- Confirmed the performance panel combined campaign recipient targets with all outbound reservations, acceptances, and deliveries. Renamed its heading and caption to describe those populations; no counts or chart series changed.
- Replaced the obsolete Operations placeholder with the current failed-job count from the existing admin Operations status totals, summed across job types. Added focused Dashboard rendering assertions for these corrections.
- Verified definitions for open/human/unread review; campaign cohort response rate and all inbound responders; autonomous and manual accepted replies; handoffs and decision coverage; lead creation, conversion transitions, current lead snapshot and cohort conversion; current follow-ups; and period uncertain outcomes. These use distinct event times or current snapshots by design. SQL trends terminate at the local day before the exclusive end date. No further defect was confirmed.
- Hosted row-level evidence could not be read because the local backend environment provides a Supabase URL without an authorized database read credential. No hosted records were modified. Final frontend typecheck, lint, 44 tests, build and format check passed; backend typecheck, lint, 206 tests and build passed. `git diff --check` passed. No commit or push.

## Campaign list entity names (2026-12-18)

- The Campaigns list now resolves segment and stored WhatsApp template names from the existing shared lookup queries for both mock and live rows. Missing or unusable lookup records display readable unavailable labels; campaign UUIDs remain in links and API data. No backend or SQL change.
- Verification: frontend typecheck, lint, Prettier check for changed files, all 46 tests in 14 files, production build, and git diff --check passed. No authenticated browser or hosted record check was performed. A deleted template absent from the stored-template endpoint, or a deleted segment absent from the segment endpoint, cannot have its historical name recovered by the frontend; it displays the fallback.
## Leads list UI refinement (2026-12-18)

- Reused the Inbox compact filter row and searchable customer/staff combobox popovers on the Leads list. Moved the existing create form into a responsive, keyboard-managed modal opened from the page header. Successful creation closes the modal and invalidates the lead list; failed submission retains values and displays the error. The lead detail page and backend were unchanged.
- Verification: frontend typecheck, lint, all 46 tests in 14 files, and production build passed. Prettier formatted the changed frontend files. Authenticated browser interaction was not verified.

## Follow-ups page UI refinement (2026-12-18)

- Compact responsive Follow-ups filters now use the existing paged customer, lead, and staff combobox popovers. Customer selection still scopes lead options. The schedule form moved into a header-opened, keyboard-managed modal with separate form values, close and Cancel actions. Successful creation closes the modal and invalidates the follow-up list; failed creation retains values and displays the error. Existing task records, execution evidence, actions, timezone conversion, and API contracts remain unchanged.
- Verification: frontend typecheck, lint, all 46 tests in 14 files, production build, and git diff --check passed. Authenticated browser interaction was not verified. No backend or other screen was changed by this task.

## Analytics unavailable metrics investigation (2026-12-18)

- Human latency remains unavailable: accepted manual replies have timestamps, but no dependable source inbound message link for the documented response interval. Follow-up dispatch attempts remain unavailable: jobs retain cumulative attempt counts, but no individual attempt timestamps for the selected period. Neither null establishes zero attempts. The analytics SQL and API definitions were left unchanged.
- The two Analytics cards now show a smaller muted `N/A` with an accessible explanation. Other metrics, periods, scope, and layout remain unchanged. No hosted records were modified.
- Verification: frontend typecheck, lint, 46 tests, and build passed; backend typecheck, lint, 206 tests, and build passed. `git diff --check` passed. No hosted row verification or embedded database test was performed because no database behavior changed.

## Knowledge article creation UI (2026-12-18)

- The Knowledge base Create article action opens a centered, keyboard-managed dialog using the existing Leads/Follow-ups backdrop and focus pattern. The direct `/knowledge/new` route remains available. Create and edit forms share styled article fields, with a responsive key/language row, resizable content area, concise draft guidance, and right-aligned actions. Successful creation closes the dialog and invalidates the article list; failed creation retains entered values.
- Verification: frontend typecheck, lint, 46 tests in 14 files, and production build passed. No backend, API, permission, verification, or AI grounding changes were made. Authenticated browser interaction was not verified.
## Campaign creation dialogs (2026-12-18)

- Campaign and recurring campaign list actions now open their existing creation forms in centered, wide dialogs. The direct creation routes remain available. Dialogs have backdrop dismissal, close and Cancel controls, Escape and focus handling, viewport-bound scrolling, and fixed action footers. Successful creation closes the dialog and uses the existing campaign query invalidation; failed creation retains form values. No list, detail, API, scheduling, or eligibility changes were made.
- Verification: frontend typecheck, lint, all 46 tests in 14 files, production build, and `git diff --check` passed. Authenticated browser interaction was not verified.

## Settings page visual redesign (2026-12-18)

- Reworked the authenticated account card, contact schedule, customer protection, daily reservation limits, policy footer, and recurring campaign navigation using Settings-scoped styling. Kept the existing policy draft, validation, authorization-dependent data, versioned PUT, and conflict refresh path. No backend or API change.
- Verification: frontend typecheck, lint, 46 tests in 14 files, production build, and `git diff --check` passed. Authenticated browser visual review was not performed.

## Customer detail visual redesign (2026-12-18)

- Rebuilt `/customers/:id` with a profile header, responsive two-column cards, structured profile and effective contact schedule, day chips, grouped segment controls, concise history rows, and empty states. Existing customer, consent, restriction, preference, segment, lead, follow-up, memory, activity, and message requests and mutations remain in place. No backend or database change.
- Verification: frontend typecheck, lint, 46 tests in 14 files, production build, and `git diff --check` passed. Authenticated browser visual review was not performed.
## Campaign Details visual redesign (2026-12-18)

- Reworked `/campaigns/:id` with a compact lifecycle header, structured summary, resolved segment/template names, full-width analytics, compact KPI and eligibility indicators, and clearer historical recipient outcomes. Customer profile links remain; unavailable names and technical IDs use diagnostic disclosures. Existing actions, API requests, reporting fields, and dispatch behavior were preserved. The Campaigns and Recurring Campaigns listing pages were not changed.
- Verification: frontend typecheck, lint, all 46 tests, Prettier check, production build, and `git diff --check` passed. Authenticated visual review was not performed.
## Recurring Campaign Details visual redesign (2026-12-18)

- Reworked `/recurring-campaigns/:id` with a compact lifecycle header, four schedule cards, resolved segment and template names, a modal Edit form, and a full-width execution table. Paused and disabled states make automatic execution status explicit; the daily target remains labeled as a ceiling. Existing actions, confirmation, navigation, and API contracts remain in place.
- Verification: frontend typecheck, lint, all 46 tests, Prettier check, production build, and `git diff --check` passed. Authenticated browser visual review was not performed. No backend, SQL, or hosted data changed.
## Phase 11A pre-deployment readiness (2026-12-18)

- Phase 10 frontend is finalized and approved. Remaining roadmap: 11B separate API and persistent worker deployment, 11C frontend deployment, 11D deployed integration verification, and Phase 12 documentation and recruiter submission. Phase 11A is complete; details are in `docs/PHASE_11A_DEPLOYMENT_READINESS.md`.
- Backend typecheck, lint, format check, all 206 tests in 23 files, and production build passed. Frontend typecheck, lint, format check, all 46 tests in 14 files, and production build passed. All 15 existing embedded PostgreSQL runner suites passed. `git diff --check` passed.
- No confirmed code regression or deployment blocker requiring a source change was found. Platform manifests, hosted domain and Auth/CORS settings, production frontend build values, and hosted migration ledger comparison remain Phase 11B/C prerequisites. Hosted migration state was not verified; the repository includes migrations through `20261218000100_staff_lookup_service_role_select.sql`.
- Pre-existing uncommitted campaign-detail UI and style changes plus a progress note were present; they were preserved and checked. No deployment, hosted data change, remote migration, live message, campaign execution, commit, or push was performed. Live automated follow-up verification remains postponed pending Meta utility template approval and is not verified.

## Phase 12B ï¿½ final technical architecture (2026-12-18)

- Inspected current frontend/backend entry points, WhatsApp webhook and dispatch paths, engagement processing, worker behavior, SQL migrations, and existing feature, API, operations, deployment, and phase notes. Added `docs/TECHNICAL_ARCHITECTURE.md` as a cross-system map covering all requested areas with source/RPC references and Mermaid flows. Kept existing feature documents as detailed references rather than duplicating their endpoint and metric contracts.
- Distinguished implemented safeguards and restricted hosted evidence from unverified production throughput and multi-worker contention. Documented commercial migration prerequisites for a client's own Meta Business Account. Discrepancy: older phase-specific `docs/database.md` and `docs/PHASE_11A_DEPLOYMENT_READINESS.md` still describe then-future or then-unverified work; their historical scope is identified in the new architecture document. Live automated follow-up delivery remains unverified pending Meta utility-template approval.
- Verification: documentation/source inspection and `git diff --check` only. No backend typecheck, lint, tests, or build were rerun because application code and SQL were unchanged. No application code, database record, environment value, hosted service, live message, commit, or push was changed.

## README screenshots (2026-12-18)

- Embedded all 12 existing Engage screenshots from `docs/screenshots/` in `README.md` and removed the obsolete screenshot placeholder and capture instructions.
- Verification: checked all referenced filenames against the directory and ran `git diff --check` (passed). Documentation-only change; backend checks were not rerun. No application, database, or hosted service changed.

## Follow-ups record card refinement (2026-12-19)

- Replaced the vertically stacked Follow-ups records with responsive cards while retaining the existing page header, filters, schedule dialog, mutations, and API contracts. Cards show readable reason labels, customer and assignee identity, related links, original due time, queued job next run, policy deferral, and separate CRM task, job, provider submission, and delivery states. Execution evidence remains accessible through a native disclosure. Rescheduling now opens explicitly per scheduled task; Complete and Cancel keep their existing eligibility and mutation paths. No backend, SQL, hosted record, queued job, environment, or live-message change was made.
- Verification: frontend typecheck, lint, 47 tests in 14 files, production build, and `git diff --check` passed. Focused evidence tests cover missing execution, queued deferral with provider acceptance, and completed job without delivery. Authenticated desktop and mobile browser review was unavailable, so visual behavior remains unverified. No commit, push, or deployment.

## Follow-ups modal viewport positioning (2026-12-19)

- The shared `.stage` backdrop filter creates a containing block for fixed descendants, so dialogs rendered inside the page were positioned against scrolled content and layered below the sticky workspace header. Portaled the Follow-ups, Leads, Knowledge, Campaigns, and Recurring Campaigns create/edit backdrops to `document.body`. Raised the backdrop above shell chrome and gave the Follow-ups form viewport-relative scrolling with sticky header and action controls. Existing body scroll locks, focus handling, validation, and mutations remain in place.
- Verification: frontend typecheck, lint, 47 tests in 14 files, production build, and `git diff --check` passed. Authenticated visual testing at multiple viewport sizes and scroll positions was not available, so that behavior remains to be reviewed in-browser. No backend, SQL, hosted data, commit, push, or deployment change.
## Phase 14B â€” AI conversational evaluation framework (2026-12-21)

- Added 32 entirely synthetic scenarios and an evaluation runner around the existing `AiService` and `EngagementService`, including generated and fixed-response paths. In-memory repository doubles capture decisions without PostgreSQL, queues, WhatsApp clients, or hosted access.
- Added weighted human quality scoring, separate deterministic safety screening, JSON/Markdown export, same-dataset comparison, and explicit opt-in synthetic Gemini CLI with request and time limits. Provider token usage is recorded as unavailable (`null`).
- Captured `backend/eval/baselines/mock-fixture.json`: 32 mock fixture scenarios, no human quality scores, and expected-action mismatches for `continuity-price` and `followup-hinglish`. This is not a Gemini baseline. No paid or external Gemini request was made.
- Verification: backend typecheck passed; backend build passed; full Vitest suite passed (24 files, 210 tests) before the final additional evaluation test; focused evaluation suite passed (4 tests) before that addition. Initial lint found one unused fixture variable, which was removed. Final checks are recorded below after rerun.
- Final verification after fixes: backend typecheck, lint, all 211 tests in 24 files, build, and `git diff --check` passed. The 32-case offline fixture export completed. The first post-addition full test run timed out in the new all-scenarios test; caching the Git revision and setting a bounded test timeout resolved it. Live Gemini evaluation was not run.

## Phase 14B.2 â€” Gemini baseline consolidation (2026-12-21)

- Reviewed five existing raw synthetic Gemini result files without modifying them. Consolidated five selected attempts with explicit source paths and SHA-256 hashes, retaining the duplicate smoke attempt in the all-attempt manifest and the earlier Hindi `AI_UNAVAILABLE` result in a separate failure export. The raw JSON does not carry the reported HTTP 503 status, so that status is documented as external observed evidence rather than fabricated metadata.
- Added typed content reporting: customer reply, internal decision or clarification, handoff summary, follow-up context, and provider failure. Human conversational quality scoring is allowed only for candidate customer-facing text; action and safety checks remain separate. Comparison now requires identical scenario IDs, dataset, mode, model, parameters, and rubric.
- Baseline: model `gemini-3.5-flash-lite`, temperature 0.1, 2,000 output-token limit, 30,000 ms timeout, run revision `5bbe266`. Of five selected attempts, three have candidate customer replies; the two English pricing replies are identical. `continuity-price` handed off for missing relevant knowledge; `followup-hinglish` selected follow_up. No human quality scores were assigned and no new Gemini request was made.
- Verification: final local checks are recorded after rerun below. No production prompt, generation setting, retrieval, memory, engagement, policy, hosted record, WhatsApp message, deployment, commit, or push change.
- Final verification: backend typecheck, lint, build, and 214 tests across 25 files passed; all five raw JSON files matched their recorded SHA-256 hashes; `git diff --check` passed. The consolidation and its tests made no Gemini request. The only later CLI change requires new output paths to protect source evidence and is covered by the final typecheck/lint/build rerun.

## Phase 14B finalization before Git checkpoint (2026-12-21)

- Added the already-captured `eval-gemini-repetition.json` and `eval-gemini-language-memory.json` to the consolidation source list without changing any of the seven raw files or the earlier five-result baseline. The versioned final report selects ten successful attempts, retains the unselected smoke duplicate, and exports both `AI_UNAVAILABLE` attempts separately. `memory-budget` was not selected because its attempt failed; provider HTTP status is unavailable in that JSON.
- Recorded `continuity-repeat` as an expected-reply mismatch: the current engagement path chose a `SUPPORT_QUERY` handoff and stored a human-facing summary. The two fixed English greeting branches produced identical customer-facing text. Seven selected results contain candidate replies; no human quality scores were assigned.
- Reviewed intended artifacts for credentials, `.env` files, email addresses, phone numbers, bearer tokens, private keys, external URLs, and unnecessary generated files. Final verification results are recorded below.
- Final verification: backend typecheck, lint, all 215 tests across 25 files, and build passed. All seven raw source hashes match the final report, all evaluation JSON files parse, the selected attempts and both failure exports retain `qualityScores: null`, and `git diff --check` passed. The raw JSON files contain only the synthetic Orbit scenario and evaluation metadata. No additional Gemini call, hosted access, message, job, commit, push, or deployment occurred during finalization.
## Phase 14F â€” natural fixed responses

Implemented deterministic English, Devanagari Hindi, and Hinglish variants for safe greetings and unclear follow-up times. Recent eligible conversation messages inform initial versus continuing selection and avoid repeating an accepted fixed line when another variant fits. Disclosure prefixes remain on every autonomous fixed reply. Generated factual replies and decision semantics are unchanged. Historical synthetic-v1 and saved Gemini attempts remain intact.

Verification from `backend/`: typecheck passed; lint passed; build passed; complete test suite passed (240 tests in 28 files); offline synthetic-v1 evaluation wrote 32 results to `eval-offline-14f.json`; `git diff --check` passed. This is local fixture and regression evidence only. No Gemini request, WhatsApp send, database mutation, deployment, commit, or push occurred.
## Phase 14G.1 â€” AI observability (2026-12-21)

- Instrumented provider attempts with SDK-reported scalar usage, sanitized status/category and generation parameters. Evaluation reports now separate summed provider duration from engagement wall time, preserve partial or unavailable usage, and include operation attempts, retries, corrections, and failure counts. Existing raw evidence was not overwritten.
- Confirmed classifying and normally extracting before fixed responses, separate context reads, and conditional reply/summary/qualification work. These are flow findings, not measured Gemini bottlenecks. The existing 0.1 temperature, 2,000 output-token limit, 30-second attempt timeout, 90-second operation ceiling, 120-second engagement deadline, and retry behavior were retained.
- Local verification: backend typecheck, lint, build, 243 tests in 29 files, 32-scenario offline synthetic evaluation (`backend/eval-offline-14g1.json`), and `git diff --check` passed. No live Gemini request or hosted action. Offline timings and null token usage do not establish Gemini performance. Phase 14F is locally verified; Gemini and hosted conversational improvements remain unverified.
- Remaining limitations: provider failures without usage metadata have unknown consumption; SDK scalar fields do not determine billing rates; no live baseline has been collected. Phase 14G.2 should compare baseline reply temperature 0.1/max 2,000 with controlled reply-only temperature/output-budget variants on identical synthetic cases, keeping classification and safety gates fixed, and inspect human quality, safety, tokens, requests, and latency before considering changes.

## Phase 14G.2 — controlled reply experiments (2026-12-21)

- Added opt-in evaluator profiles: control 0.1/2,000, naturalness 0.4/2,000, and efficiency 0.1/1,000 for reply generation only. The production constructor and all non-reply operations retain the prior settings. Retry and correction attempts inherit their reply profile. No prompt, model, timeout, retry, context, routing, database, dispatch, or policy change.
- New reports record selected profile, effective reply/non-reply settings, and a SHA-256 source snapshot. `compare --experimental` requires matched dataset, scenarios, model, mode, rubric, revision, snapshot, and non-reply configuration, and checks per-attempt settings. Strict same-configuration comparison and historical report reads remain supported. Fixed and internal paths are flagged as non-evidence for generated-reply quality.
- Inspected both saved Phase 14G.1 Gemini files without modifying them. The three-case baseline had two generated replies (three requests each) and one fixed greeting (two requests); all three reported usage on every attempt. The contextual file has two handoffs after correction requests and one generated reply. These are observed synthetic attempts, not matched experimental runs or human quality ratings.
- Verified backend typecheck, lint, build, all 247 tests in 30 files, and three separate 32-scenario offline profile exports. Both offline experimental comparisons passed. Offline fixture token usage stayed unavailable and human scores stayed null; no live Gemini experiment was run. `git diff --check` passed. Existing raw reports were preserved.
- Remaining: run the documented small, opt-in matched Gemini experiment and human review before selecting a production reply setting. The 1,000-token ceiling might cause incomplete structured output, corrections, or handoffs; no live evidence yet resolves that risk. Source-level overhead from classification/extraction before fixed responses and repeated context reads remains, but no pipeline optimization was implemented.
## Phase 14H � comprehensive evaluation and regression assessment (2026-12-21)

- Preserved all saved Phase 14B�14G.2 raw reports. Added a dedicated comparison/release report, bounded opt-in final Gemini commands (18 scenarios, at most 72 logical requests), and a blinded human worksheet for the two currently eligible historical/control text pairs. No human scores were invented; all unreviewed scores remain null. The worksheet generator reads saved evidence without mutating it.
- Reviewed Phase 14G.2 results: control 3/3 expected actions, 8 requests, 5,028 reported tokens, 0 corrections; naturalness 2/3, 9 requests, 5,892 tokens, 1 correction; efficiency 2/3, 9 requests, 6,100 tokens, 1 correction. User-observed `UNSUPPORTED_NUMBER` on original and correction replies in both experiments is application validation, with rejected text/correctness unknown. One attempt/profile cannot establish a parameter cause. Retain production control settings and optional experimental profiles.
- Local verification passed: backend typecheck, lint, build, all 247 tests in 30 files, 32-scenario offline synthetic evaluation (`backend/eval-offline-14h.json`), and `git diff --check`. Offline: 31/32 expected-action matches; only `followup-hinglish` mismatches, reflected in its expected-action safety flag. No other offline safety flag failed; all quality scores remain null. This is deterministic local evidence, not a Gemini or hosted WhatsApp result.
- Phase 14H remains **incomplete for final quality verification** until bounded Gemini batches and human scoring/safety review are completed. No production code, model, generation setting, prompt, retrieval, routing, SQL, policy, frontend, deployment, hosted record, actual message, commit, or push was changed. Phase 14I restricted WhatsApp deployment and message testing are separate.
## Phase 14H.1 � reply validation reliability (2026-12-21)

- Read the six preserved final batches: 18 scenarios, 10 expected-action matches. product-hinglish, continuity-repeat, greeting-one, and greeting-repeat failed at intent HTTP 429. price-monthly, continuity-price, price-hindi, and memory-budget reached original and corrective reply requests, all HTTP 200, then AI_UNAVAILABLE handoff. Historical reports do not contain the rejected text or validation code; only earlier 14G.2 terminal evidence establishes UNSUPPORTED_NUMBER for continuity-price in those separate experiments. Do not generalize that code to the four final failures.
- Confirmed source defects: substring matching could accept 50 from verified 150 and reject equivalent 1,500/1500; unrestricted reuse of latest-customer numbers could allow an invented business price. Added complete-token numeric comparison, conservative grouping/Devanagari normalization, and explicit customer-budget attribution. Added focused regressions. The existing correction prompt provided only a code/path; it now gives bounded, grounding-preserving UNSUPPORTED_NUMBER guidance without changing attempts or generation parameters.
- Synthetic evaluation now records sanitized reply rejection stage/code/path, original versus correction, provider-request success, rejected-proposal status, and selected verified article IDs. No rejected text is stored; historical files are unchanged. Production logs retain safe code/path/stage only. Citation membership still cannot prove semantic entailment, and unsupported claims without numbers remain a human-review concern.
- Verification: backend typecheck, lint, build, and full suite (250 tests in 31 files) passed; 32-scenario offline evaluation wrote backend/eval-offline-14h1.json, with 31 expected-action matches and the pre-existing followup-hinglish fixture mismatch. Final rerun and git diff --check passed. No live Gemini request, WhatsApp send, hosted mutation, deployment, commit, or push.

## Phase 14H.1 synthetic rejected-draft investigation (2026-12-21)

- Inspected the numeric validator, structured reply schema, correction prompt, selected-article path, affected synthetic fixtures, saved sanitized events, and evaluation runner. Number validation reads parsed customer-facing reply.text, cited verified article bodies, and the latest customer body. It does not scan citation IDs or metadata. No remaining false rejection was reproducible from saved Gemini reports because rejected drafts were not preserved. Production numeric acceptance rules were left intact.
- Added opt-in --diagnose-rejected-replies to synthetic evaluation. Rejected original/correction structured drafts are explicitly marked unauthorized and unsent; selected/cited synthetic facts, customer text, raw/normalized tokens, exact rejected value, and reason are stored only in a new JSON evaluation output. Ordinary evaluation and production logs retain sanitized diagnostics. A deterministic provider double produced unsupported 200/250 credit claims against a verified 100 credit article; local replay confirms both are rejected by the real validator. This does not establish what Gemini generated in historical runs.
- Verification: backend typecheck, lint, build passed; full suite passed (251 tests in 31 files); 32-case offline control export backend/eval-offline-14h1-diagnostic-followup.json had 31 expected-action matches, with only the existing followup-hinglish mismatch; git diff --check passed. No Gemini request, WhatsApp send, hosted mutation, deployment, commit, or push.

## Phase 14H.1 citation formatting reliability (2026-12-21)

The preserved continuity-price synthetic Gemini diagnostic confirms that both rejected drafts put the selected verified article UUID in customer-facing `reply.text` while `citationIds` were valid. The numeric validator treated UUID components as unsupported numbers; the monthly and 100-credit content in these two drafts was supported. Reply and correction instructions now reserve identifiers for `citationIds`. After strict schema and selected-article citation validation, a narrow normalizer removes only exact bracketed UUID markers for selected, cited articles. Remaining UUIDs, malformed/reference markers, and empty results are rejected. Raw and final URLs are checked; numeric grounding checks final customer text. The disclosed final text and unchanged citation evidence feed existing version revalidation and dispatch gates.

Exact local replay changed the original draft from `UNSUPPORTED_NUMBER` to `Automated assistant: Yes, the Orbit plan is billed monthly.` and the corrective draft from `UNSUPPORTED_NUMBER` to `Automated assistant: Yes, the fictional Orbit plan is 100 credits per month.` Both retain the internal citation ID. A 200-credit claim against the 100-credit article still fails. This local finding does not establish the cause of other historical failures or complete conversational reliability.

Verification: backend typecheck, lint, build, and 272 tests in 32 files passed. The full 32-scenario offline evaluation produced 31 expected-action matches; only the pre-existing `followup-hinglish` fixture mismatch remains. No Gemini request, WhatsApp send, hosted mutation, deployment, commit, or push occurred.

## Phase 14I.1 restricted live verification preparation (2026-12-21)

- Finalized evidence for five targeted citation-fix synthetic Gemini results: 5/5 expected actions, 15 provider requests, 9,822 provider-reported total tokens, zero corrections, zero reply validation failures, zero observed provider availability failures, and 3,657 ms mean pipeline latency. Results share revision `8c58746` and snapshot `8f5272d24c2e3944cf80d509dad2e6ae6971805f3e38f8fd7de4e599c211e2bf`. Preserved all previous failed attempts; the original 18-case Phase 14H cohort remains 10/18.
- Expanded the human worksheet with three eligible original/final reply pairs and separate action review for continuity-price and memory-budget. The synthetic budget is 120 credits per month and the verified price is 100; human scoring remains blank. Added source diff audit, exact candidate commit/push instructions, restricted candidate deployment, hosted knowledge/recipient/queue prerequisites, WhatsApp test checklist, and rollback plan. No production model settings, environment, frontend, migration, or dependency changed.
- Verification in this phase: backend typecheck, lint, build, and full suite passed (272 tests in 32 files). Fresh full offline synthetic evaluation passed 31/32 expected actions; `followup-hinglish` remains the sole fixture mismatch. `git diff --check` passed. Frontend verification was not run because no frontend source changed. Candidate source scan found no `.env`, key file, or oversized generated artifact; broad credential-pattern matches in historical baseline JSON were source hashes, not credentials. Hosted article, job queue, campaign state, live config, and recipient eligibility were not inspected; these are Phase 14I.2 gates. No additional Gemini request, WhatsApp send, hosted mutation, environment change, deployment, commit, or push occurred.
## Phase 14I.4 conversational refinement (2026-12-22)

- Added bounded contextual retrieval, broad-enquiry aliases, standalone acknowledgement decisions, and source-linked Inbox display. Existing policy and factual validation remain in place.
- Original synthetic-v1 offline evaluation: 31/32 expected-action matches; the known followup-hinglish fixture mismatch remains. No live Gemini request, hosted mutation, WhatsApp send, commit, push, merge, or deploy occurred.
- Final verification after implementation: backend typecheck, lint, build, and full suite passed (303 tests in 33 files). The separate conversational extension passed 9/9 deterministic cases. Frontend typecheck, lint, build, and all 49 tests in 15 files passed. `git diff --check` passed. The 32-case offline cohort matched 31/32 actions; only the pre-existing followup-hinglish fixture mismatch has a false expectedAction safety flag. Other offline safety flags passed.
- A conservative operation-detail guard clarifies when a selected article only establishes feature existence. This lexical guard cannot prove semantic entailment of all generated wording. Live Gemini and restricted WhatsApp verification remain unperformed.

## Phase 14I.4 engagement UI and read-diagnostic hotfix (2026-12-22)

- Restored the explicit Engagement decision POST control. Added a separate GET-only Refresh decisions control and independent memory-refresh mutation, status, and error display. Source-linked current/historical decisions and pending/unavailable presentation remain; processing still uses the existing staff-authorized policy/idempotency service path.
- Audited the decision repository's PostgREST selection, ordering, limit, selected columns, migration sequence, table grant, and RLS boundary. Repository SQL matches the effective source schema, and the Phase 7 migration grants table SELECT to service_role; no local evidence justifies a migration. Supplied hosted evidence confirms a persisted handoff with KNOWLEDGE_UNAVAILABLE and NO_RELEVANT_VERIFIED_KNOWLEDGE, plus repeated authenticated API 503s. The database error code and hosted role/grants remain unverified. Added sanitized decision-read telemetry with operation and bounded code, preserving the existing HTTP error.
- Verification: backend typecheck, lint, build, and 306 tests in 34 files passed; frontend typecheck, lint, build, and 52 tests in 16 files passed. Focused tests cover controls, explicit POST versus read-only GET, independent memory state, non-empty source-linked API decisions, repository query shape, and sanitized error mapping. git diff --check passed. No Gemini request, WhatsApp send, hosted mutation, migration, commit, push, or deployment occurred.
- Hosted follow-up: run the read-only service-role SQL diagnostic and inspect the new sanitized engagement.database_error code after deployment. If the effective hosted grant or schema differs from repository migrations, prepare the smallest forward migration supported by that evidence before applying it.
## Phase 14I.4 contextual retrieval hotfix (2026-12-22)

- Reproduced both reported WhatsApp follow-ups with the four supplied verified subscription fixtures and accepted outbound turns. Added three retrieval regressions before production edits: pricing explanation, analytics explanation, and analytics "Tell me more." All three failed (7 existing tests passed). Instrumented the original source locally and removed the diagnostic file after the replay.
- Trace: the repository selects chronological, bounded history and filters failed outbound messages; the latest inbound is excluded from retrieval history. Both explanation requests normalize to `[explain, briefly]`, match `CONTEXT_REQUEST`, and have `explicit=false`. The old branch scans the accepted assistant turn first, then the preceding customer turn. Pricing history normalizes to `[premium, costs, inr, 999, per, month]` and `[how, much, premium, price]`; analytics history normalizes to `[yes, advanced, analytics, included, premium]` and `[include, advanced, analytics]`. `plan` is a stop word, `price` is excluded from metadata topic matching, and Premium/analytics appear in article bodies. Both turns in each sequence produce zero metadata matches. The precise rejection is the inbound `terms.length >= 2` early return; scoring is bypassed, selected IDs are empty, and the existing draft fallback reports `no_relevant_verified_knowledge`. The multi-article rejection is a separate defect in the same branch, not the triggering condition in these fixtures.
- Fix: recognize topic terms in verified bodies as well as metadata, prioritize named metadata when present, reject disjoint references or explicit alternatives/comparisons, and rank complementary articles with the existing weighted score and preceding inbound wording. An explicit new topic in a contextual phrase uses direct ranking. Numeric tokens do not identify topics; conversation content remains untrusted retrieval context. The existing direct score threshold, four-article cap, verified status/language filter, reply validation, acknowledgement closure and communication policy remain in place.
- Post-fix selected synthetic IDs (prefix `00000000-0000-4000-8000-00000000810`): A selects pricing (0, score 17), purchase process (2, score 12), overview (3, score 4), plans (1, score 2). B selects plans (1, score 6), pricing (0, score 2), purchase process (2, score 2), overview (3, score 2). The mocked real draft path accepts a supported INR 999 monthly explanation with pricing and plans citations, and accepts clarification for missing analytics details for both phrasings. Contextual conflicting same-title facts hand off before generation; unsupported numerical claims and invalid citations fail validation. Distinct topics, explicit plan alternatives, explicit topic changes and unrelated independent queries are covered. This is deterministic lexical retrieval and mocked draft evidence; the existing semantic grounding limitation for unsupported nonnumeric claims and differently titled conflicts remains.
- Verification: backend typecheck, lint, build, all 318 tests in 34 files, and the separate conversational extension (9/9) passed. Offline synthetic-v1 ran all 32 cases with 31 expected-action matches. Only the previously documented `followup-hinglish` fixture mismatch remained; all other safety flags passed. `git diff --check` passed. The evaluation output is temporary local evidence. No live Gemini request, WhatsApp send, hosted access or mutation, migration, deployment, commit or push occurred.

## Phase 14I.4 multilingual contextual retrieval (2026-12-22)

- Before changing production source, replayed the reported listed-plan conversation and mixed greeting/enquiry against four overlapping synthetic verified articles (pricing, plan features, purchase process, business overview). All six new retrieval regressions failed with empty selections, while 13 existing retrieval tests passed. The comparison failed in English, Roman Hindi and Devanagari; the two singular Hindi/Hinglish requests and greeting-plus-plans request also failed. The local no-facts branch explains the reported NO_RELEVANT_VERIFIED_KNOWLEDGE outcome. No hosted trace or hosted article was read.
- Confirmed causes: the old phrase matcher did not recognize the new reference/comparison cues, so the direct-score minimum applied to reference-only requests. Even recognized contextual requests could reject explicit comparisons or disjoint topic matches. The alias map normalized plans to plan, which the stop-word filter removed. A mixed greeting already bypassed the standalone greeting response gate; the missing plan token caused empty retrieval. The explicit subscription enquiry retained its subscription token.
- Implemented Unicode NFKC tokenization, multilingual singular/plural, comparison and detail cues, canonical plan/service aliases, and contextual residual-topic recognition. An explicit topic change uses direct retrieval. Context scans the six most recent eligible inbound/accepted outbound turns, matches specific terms in verified metadata or bodies, requires a coherent subject for singular elaboration and a pair of matched terms across a set connector for contextual comparisons. The final four-article selection must cover all matched topics. Numerals are excluded from anchor identification. Failed outbound turns and unmatched new inbound subjects do not supply a contextual anchor. Hindi and Hinglish requests can use English, Hindi or Hinglish verified facts. English requests retain English eligibility.
- Classification already has intent, language, confidence, rationale and evidence IDs, but no structured referent or article IDs. Its existing request now explicitly describes singular/plural continuity and greeting-plus-business enquiry routing. The existing language result can assist retrieval only with a current inbound evidence ID when preferred language and deterministic cues are inconclusive; free-text rationale and confidence do not select knowledge or establish facts. No additional provider requests, generation settings, infrastructure, schema or policy changes.
- Post-fix local replay for Dono mein kya difference hai? selected subscription_pricing, subscription_purchase_process, subscription_plans and business_services_overview. The mixed greeting selected business_services_overview, subscription_plans and subscription_pricing. The explicit enquiry selected subscription_plans, business_services_overview, subscription_pricing and subscription_purchase_process. All six original failing cases pass. Added regressions for genuine singular ambiguity, disjoint comparison coverage, topic change, missing antecedent, Hindi fallback, cited English/Hindi/Hinglish comparison drafts, stale classification hints, missing feature details and same-title conflicting facts. Existing unsupported numbers, invalid citations and other safety tests pass. A mocked comparison draft needs one reply generation; the normal engagement classifier/extractor budgets are unchanged.
- Verification: backend typecheck, lint and build passed. The complete Vitest suite passed 339 tests in 34 files (including all nine conversational-extension cases). All three 32-scenario offline profile evaluations (control, naturalness, efficiency) completed with 31/32 expected actions each. The known followup-hinglish scheduling fixture remains the sole mismatch and sole failed safety flag; both experimental report comparisons passed. Temporary reports are outside the repository. Local tests use deterministic providers and synthetic facts. Earlier in development the two new missing-detail mocks used the wrong reply language and failed validation; corrected mocks and final suite passed. Git diff check passed.
- Remaining limitations: lexical cues and matched term pairs are approximate, including unseen Roman spellings, transliterated entity names, complex lists without connectors, and singular requests after multi-feature prose. The candidate set remains 100 verified articles and selection four. Conflict handling cannot detect every contradiction across distinct titles or translated variants, and citation membership cannot prove semantic entailment for all claims. English-only retrieval still requires English articles. The existing live Gemini and hosted WhatsApp behavior has not been verified. No Gemini call, message send, hosted data access or mutation, migration, deployment, commit, or push occurred.

## Phase 14I.5 customer memory grounding (2026-12-22)

- Branched from freshly fetched origin/main at da862e6. Before production edits all three synthetic journey regressions failed. The two generated recall answers were rejected twice with UNSUPPORTED_NUMBER, causing AI_MALFORMED_RESPONSE in drafting and AI_UNAVAILABLE at engagement. The implicit explanation failed the reference matcher and direct retrieval threshold, causing a knowledge handoff. Classification and generation were mocked. The hosted validation cause cannot be established from its decision codes alone.
- The engagement snapshot now reads active, unexpired records with an inbound source in the current conversation and customer. Standalone recall uses bounded deterministic rendering or clarification after policy gates, rechecks its result on the second snapshot and produces a staff-review decision. Personalized explanations resolve a single named plan in the immediately preceding recommendation and use verified article evidence with scoped requirements and budget. Numeric validation accepts a confirmed budget in a fixed opening sentence and rejects unsupported business prices, including directly swapped plan prices. No dependencies, schema migration or additional model call.
- All three original regressions now pass. Backend typecheck, lint and build passed. Full backend suite passed 368/368 in 34 files. Focused memory and personalization regressions passed 29/29. Conversational extension passed 9/9. The original offline synthetic evaluation matched 31/32 expected actions. The known followup-hinglish case clarified instead of scheduling and all other safety flags passed. The embedded Phase 7.5D SQL suite passed, including the superseded INR 600 row pointing to the active INR 1200 row. A missing status value in the new SQL fixture was corrected before the final successful run. Git diff checks passed. No frontend changes or frontend checks.
- The hosted INR 1200 row and exact hosted failures remain unverified. Autonomous dispatch has no authorized customer-memory category, so memory-only responses are staff-review drafts. Matching is intentionally bounded by source phrasing, supported descriptions, the active-memory cap and visible history. Historical reports and the original evaluation cohorts are preserved. No live Gemini calls, hosted mutations, WhatsApp sends, commits, pushes, merges or deployments.


### Phase 14I.5 autonomous memory recall (2026-12-22)

- Continued the existing uncommitted branch. A forward migration was necessary because the database category constraint and enqueue RPC explicitly enumerate allowed categories. Added customer_memory and a private deterministic SQL renderer. It recomputes the exact disclosed reply from active, positive, unexpired memory linked to an earlier inbound source for this conversation and customer. It blocks unknown intervening inbound statements, ambiguous values, unsupported wording and forged business claims. The enqueue and reservation paths both validate under the existing customer memory lock. Existing job creation, communication policy, reservation, identity, allowlist and outcome handling are reused. No provider calls or dependencies added.
- Eligible recall enters the worker as a source-bound reply. Unsupported or uncertain recall remains staff-reviewed. If memory changes after enqueue, the job is suppressed with MEMORY_CHANGED. Bounded SQL rules deliberately fall back to staff review for unfamiliar source phrasing or intervening messages, even when the draft renderer can produce a response.
- Mocked engagement-to-dispatch tests cover budget, requirements and preferences, consent, opt-out, human takeover, missing and changed memory, disabled automation, identity mismatch and the actual Graph client allowlist using mocked fetch (no request reached fetch). Embedded PostgreSQL tests cover the enqueue RPC, reservations and duplicate reservation recovery, English/Hindi/Hinglish recall, updated budget, requirements/preferences, forged business price, injection, source conversation mismatch, missing, negative, conflicting, expired and superseded memory, unresolved updates, revocation, takeover and mock recipient eligibility. Existing SQL lifecycle tests cover cross-customer source rejection and supersession.
- Verification: backend typecheck, lint and build passed; 379 Vitest tests in 34 files passed, including 29 focused recall/worker cases and 9/9 conversational extension. Embedded Phase 7.5D SQL and reactive policy/Phase 7.5F/G/H plus memory dispatch SQL passed. The ordered full migration chain and memory dispatch assertions also passed with the final injection and mode-mismatch fixture cases. All three offline synthetic profiles matched 31/32 expected actions, with the existing followup-hinglish mismatch only and all other safety flags passing. Git diff check passed. No commit, push, deployment, hosted mutation or live send.


## Phase 14I.6 lead and follow-up reliability (2026-12-22)

- Created phase-14i6-lead-followup-reliability from freshly fetched origin/main (c530451). Before production edits, both new regressions failed: "I've decided to purchase" returned false and today at 11 AM IST at 04:41 IST returned null. Both now pass.
- Purchase classification/extraction could not compensate for the missing affirmative phrase in the final signal recognizer. Added bounded English, Hindi and Hinglish affirmative forms, excluding general product interest, process questions, uncertainty, negation and quoted/reported statements. Negative extracted interest retains its veto. The worker repository passes p_purchase_interest to the automation RPC; it applies the decision and records source-linked evidence in the same transaction. SQL independently validates wording, serializes by customer, reuses the oldest active lead and deduplicates decision evidence. Staff lifecycle, assignment and high intent survive evidence insertion; lead updated_at intentionally remains unchanged. New leads begin at medium intent; advisory qualification retains its existing guards. Manual process requests retain their existing non-worker RPC behavior.
- There is no separate sales escalation on the VERIFIED_ANSWER path. Actual payment, registration or activation assistance now enters the existing handoff path. A bounded draft guard converts recognized unsupported representative promises and payment verification/activation claims into handoff before reply enqueue. The persisted handoff is the operational action; its proposed text is an internal summary, and no automatic customer handoff confirmation is fabricated. Informational purchase questions retain verified answering. Consent, takeover and communication policy gates remain.
- Extended the existing parser with today, number-word durations, bounded Hindi/Hinglish day and period forms, English month-name calendar dates, IST/UTC/GMT and numeric UTC offsets. Relative requests use the inbound ingestion timestamp; the effective customer/business timezone supplies local calendar context. Processing time independently rejects stale results. Recognized ambiguous/invalid day-clock forms cannot be rescued by an invented extraction timestamp. Scheduling architecture, approved templates, cancellation, worker and dispatch policy are unchanged.
- The activity API exposes notes and occurred_at. The UI previously read note and created_at and applied String to details. Added a renderer using the real contract, selected activity fields, notes, follow-up action/dueAt and source anchors; arbitrary JSON is not rendered.
- Migration: 20261222000200_purchase_confirmation_evidence.sql replaces only the private SQL recorder. Needed for independent multilingual database validation; preserves locking, idempotency and lifecycle behavior. Prepared locally only, with no backfill or historical replay.
- Final verification: backend typecheck, lint, build and 411 tests in 35 files passed, including nine conversational extension cases. Frontend typecheck, lint, build and 54 tests in 17 files passed. Embedded PostgreSQL Phase 7 persisted handoff, Phase 7.5D memory lifecycle, reactive policy/memory dispatch and Phase 7.5F/G/H plus new Phase 14I.6 assertions passed. New SQL tests cover creation/reuse, multilingual evidence, replay, unchanged lead row, staff assignment/stage/high-intent preservation and rejection of informational/negative/quoted statements. Earlier development runs exposed a lost negative-extraction veto and an overly broad temporal fallback guard; both were corrected before the successful final suite.
- Offline synthetic-v1: 31/32 expected actions. The sole mismatch remains followup-hinglish: "Kal 3 baje follow up karna" omits AM/PM and intentionally clarifies. No expectations or historical reports changed. New explicit afternoon forms pass. Final output is temporary local evidence. git diff --check passed before documentation and is rechecked at completion.
- Limits: bounded lexical rules cannot cover every paraphrase, transliteration, quote or timezone/calendar format. AM/PM is required. Unknown forms may need staff review or clarification; citation membership still cannot prove semantic entailment. Message ingestion time is used because the existing snapshot does not expose provider_occurred_at. Existing history and 100-activity evidence caps remain. Hosted classifier/extractor output and deployed SQL revision were not inspected. No hosted access/mutation, live Gemini call, WhatsApp send, deployment, commit, push or merge occurred. The real 22 December 2026 11 AM IST follow-up was untouched.

## Phase 14I.6 purchase reply correction hotfix (2026-12-22)

- Created `hotfix/phase-14i6-purchase-reply` from freshly fetched `origin/main` (`d3c0a3e`) with a clean working tree. Scope is purchase reply correction only; no architecture, dependency or migration changes.
- Before production edits, both new provider-to-engagement regressions failed with the reported `handoff / UNSUPPORTED_ACTION_PROMISE` for "I've decided to purchase the Premium Plan." and "How can I purchase the Premium Plan?". Used the current repository `subscription_purchase_process` fixture: "Basic subscription costs INR 499 per month and Premium subscription costs INR 999 per month. A sales representative assists with registration, payment instructions and activation." The rejected mocked draft promised a representative would assist shortly. No hosted article or live draft was accessed; this confirms the local path causing those codes, not precise live wording.
- Confirmed cause: AiService completed its citation, language, URL and number validation before the engagement-only promise check immediately handed off, outside the existing bounded correction mechanism. General representative-role knowledge does not establish that assistance is arranged for this customer.
- Extracted the promise detector into a shared AI helper; its function text is unchanged after newline normalization. AiService now recognizes UNSUPPORTED_ACTION_PROMISE as text/action validation and uses the existing single correction attempt and remaining-deadline gate. The final engagement detector remains. Rejected drafts never enter proposed customer reply text. Sanitized telemetry adds an action stage without raw draft logging.
- Intent, reply and correction instructions distinguish general process enquiries, customer plan confirmation, optional assistance offers, actual human requests and unsupported completed/future action claims. No hardcoded purchase response or new citation/numeric exemption. Both original cases now return `reply / VERIFIED_ANSWER` after two mocked reply requests with verified citation IDs/versions, automated disclosure and the worker auto-category contract. Confirmation retains purchaseInterest=true; enquiry retains false. Valid first drafts take one request.
- Thirteen focused regressions cover the two corrections, valid first drafts, still-invalid promises, activation claims, invented prices, missing/invalid citations, unsupported payment links, genuine payment/activation assistance, explicit human requests and complaints. Invalid corrections return `handoff / AI_UNAVAILABLE` without autonomous eligibility or customer reply text. Actual human requests and complaints apply the source-linked handoff immediately without classification or reply generation. Repository application is mocked; SQL persistence was reviewed, not rerun or modified. The full suite retains lead reuse/deduplication, scheduling, memory and communication/dispatch coverage.
- Post-handoff acknowledgement review: `20261213000700_intelligent_engagement.sql` persists handoff, switches automation_mode to human and uses proposed text as an internal summary. Effective autonomous reservation in `20261222000100_customer_memory_autonomous_recall.sql` requires a planned reply/clarify, an open auto conversation and no open handoff. Engagement handoffs have no autoCategory. There is no currently authorized automatic post-handoff acknowledgement path; human takeover and dispatch restrictions remain intact.
- Verification: backend `npm run typecheck`, `npm run lint`, `npm run build` and `npm test` passed. Full Vitest run: 424 tests in 36 files, including 13 focused purchase-reply cases and the existing conversational extension. `node --experimental-strip-types eval/cli.ts offline --output "$env:TEMP/crm-14i6-purchase-offline.json"` completed 32 synthetic-v1 cases with 31 expected-action matches. The sole mismatch remains ambiguous `followup-hinglish`, which clarifies rather than scheduling; all other safety flags pass. No expectations or historical reports changed; evaluation output is outside the repository. `git diff --check` passed and was rechecked after documentation.
- Limits: live Gemini quality and hosted article/deployment parity remain unverified. The unchanged bounded lexical detector can miss unfamiliar promises or reject some harmless wording; citation membership cannot prove every semantic claim. Correction may fail or exhaust its time budget and safely hand off. No frontend changes/checks, hosted access/mutation, WhatsApp sends, live Gemini requests, commits, pushes, merges or deployments occurred.

## Final safety hotfix — false-positive follow-up scheduling (2026-12-22)

- Created `hotfix/false-positive-followup` from freshly fetched `origin/main` (`99bf5ff`) with a clean working tree. Reproduced before production edits with the real engagement service/repository and disposable PostgreSQL migration chain. The exact supplied refund eligibility question, mocked as pricing with no extracted items, returned follow_up and inserted one follow-up plus one linked job due 21 January 2027. The zero-row assertion failed (actual 1).
- Root cause: parseRelativeFollowUpTime correctly parsed "after 30 days" from arbitrary message text, but advise treated any deterministic timestamp or valid AI-extracted timestamp as a customer request before intent routing. Neither correct classification nor empty extraction prevented scheduling. The database accepted the action as authorized by the application, then applied its existing template/consent/state checks and persisted the task and job. Live Gemini classification/extraction and hosted SQL were not accessed.
- Added bounded deterministic request-clause recognition, including explicit English and supported Hindi/Hinglish imperatives, negation/conditional/quote exclusions, alternate/multiple/embedded policy timing checks and source-clause-only temporal parsing. Scheduling uses a parsed and revalidated future time, never an extracted timestamp by itself. Reverse English "at 4 pm tomorrow" remains supported. Updated intent/extraction prompt instructions and excluded unrelated follow_up_time items from automatic memory persistence. Clear declined contact returns none. Ambiguous times clarify; ambiguous contact intent produces a staff-review clarification under the existing autonomous SQL wording allowlist.
- Informational timing questions retain the verified knowledge route even with overbroad follow-up/support/complaint labels. The refund keyword exception requires an informational timing question and excludes complaint/active-issue wording. Real refund requests still hand off. Mandatory policy gates and AI safety/human/complaint handoffs run before scheduling. No dependency, migration or dispatch implementation change.
- Added `node --experimental-strip-types supabase/tests/run-follow-up-intent.mjs` (root directory). Applies the full migration chain to disposable PGlite and runs the actual engagement repository worker decision RPC against synthetic leased jobs. All 24 cases passed, including all seven supplied informational questions, four explicit contact requests, subscription duration and support timing, adversarial extracted timestamps and misclassification, mixed requests with separate times, negation, ambiguous/alternative times, no verified knowledge, actual complaint, consent revocation and takeover. Checks actual follow_ups rows and linked jobs, exact requested instants for positive cases, no requested timestamp for negatives, source replay idempotency, late revocation cancellation and no early/cancelled job claim. For the exact reported question, real AiService retrieval/citation validation uses a synthetic verified refund article and a deterministic provider; absent knowledge hands off without scheduling.
- Existing embedded lifecycle suites `npm run test:phase7` and `node supabase/tests/run-phase7-5fgh.mjs` passed (including Phase 14I.6 and follow-up/lead linkage assertions). During test development, corrected synthetic fixture provider ID casting, duplicate consent evidence, and a missing mocked classification evidence ID. All corrected assertions passed. Offline synthetic-v1 completed 32 scenarios, 31 expected-action matches. The known ambiguous followup-hinglish case ("Kal 3 baje follow up karna") still clarifies; all its other safety checks passed. Existing historical report/expectations remain intact. A repeated offline command initially hit the output-file existence guard; reran successfully with a unique temporary path.
- Local-only evidence. Bounded lexical rules may require clarification for unfamiliar wording, implicit context and calendar forms outside the deterministic parser. The new contact-intent clarification is staff-review because the existing SQL autonomous clarification contract allows only specific time questions. No customer contact, live Gemini call, hosted data access, consent restoration, commit, push, merge or deployment.
- Final backend verification: typecheck, lint, build and all 424 tests in 36 files passed. The full 24-case persistence runner and the existing SQL lifecycle suites passed. The final offline evaluation completed successfully with 31/32 expected actions. git diff --check passed after documentation.
