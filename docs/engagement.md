# Phase 7 engagement

Apply `20261213000700_intelligent_engagement.sql` after the Phase 6 migration. Start the API and the separate worker. Gemini remains optional for the application overall, but the engagement processing and memory refresh endpoints require `GEMINI_API_KEY` and `GEMINI_MODEL`.

## Configuration

- `ENGAGEMENT_FOLLOW_UP_TEMPLATE_ID`: ID of an approved utility template in the configured WhatsApp business account. The worker supports zero or one body parameter. A single parameter receives a short customer-specific requirement, interest, or commitment; when none is explicit, it receives `your enquiry`. Templates with unsupported parameters are skipped with `TEMPLATE_PARAMETERS`.
- `ENGAGEMENT_CUSTOMER_DAILY_CAP`: maximum recent outbound reservations per customer considered by the next-best-action engine, default 3.
- `CAMPAIGN_CUSTOMER_COOLDOWN_HOURS`: cooldown used by campaign and follow-up dispatch, default 24.
- `CAMPAIGN_DAILY_SEND_LIMIT`: shared UTC-day outbound reservation cap for campaign and follow-up dispatch, default 1000.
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

Phase 7.5A uses the same deterministic classifier as signed webhook intake. Global opt-out text yields no engagement action, marketing-only opt-out text yields no promotional action, and an ambiguous communication restriction requests human review. The persisted global consent state is rechecked by `apply_engagement_decision` and follow-up reservation; marketing restrictions are visible in the engagement snapshot but do not block otherwise permitted utility support. Inbound engagement processing remains staff-triggered. A later ordinary product enquiry does not restore consent or clear a marketing restriction.

Only an explicit, unambiguous future customer time can schedule an automated follow-up. The database requires an approved utility template, creates a unique follow-up job, and records the source message. A new inbound message cancels pending engagement follow-ups. At dispatch, the worker rechecks consent, test/live eligibility, conversation takeover, open handoffs, template status, newer inbound messages, cooldown, and the shared daily cap. It reserves a unique outbound message before calling Meta. Leases, bounded exponential retry, and permanent failure state cover preparation errors. A timeout, connection failure, rate limit, or server error after submission is marked `UNCERTAIN` and never automatically resubmitted. Staff should reconcile it against provider status webhooks.

Customer memory stores interests, preferences, requirements, budgets, commitments, requested times, interactions, and summaries with source message references. Response generation receives at most five memory items relevant to the latest question, eight recent messages, and four verified articles. No AI output directly writes to the database or sends WhatsApp; the deterministic service and SQL functions own those actions.

## Verification

Run `npm run test:phase7` at the repository root. Run `npm run typecheck`, `npm run lint`, `npm test`, and `npm run build` in `backend`. These tests use disposable embedded PostgreSQL and mocked Gemini and WhatsApp clients. No real customer contact occurs.
