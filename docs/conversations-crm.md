# Conversations and CRM (Phase 5)

## Phase 7.5H lead automation

Automatic inbound engagement can create or associate one active lead for explicit purchase evidence. The source inbound message and decision are recorded in a system activity; reliable campaign recipient attribution is copied only on first acquisition. A per-customer database lock and insert guard prevent new duplicate active leads while preserving historical duplicates. Existing assignment and staff decisions are not overwritten. Existing AI qualification is advisory and may update only a new, unassigned, unchanged lead with current cited evidence. Routine price enquiries, rejection, and reported payment do not convert or lose a lead. Terminal leads remain closed. Migration: `20261216000700_autonomous_engagement_leads.sql`.

All routes use the `/api/v1` prefix and require an active staff bearer token. Admins may assign conversations and leads. Agents may change conversations and leads assigned to them; an agent-created lead or follow-up defaults to that agent. Active staff can read the inbox and CRM worklists. The database checks actor status, assignment, and expected version inside each state-changing transaction.

## Conversations

| Method | Route | Purpose |
| --- | --- | --- |
| `GET` | `/conversations` | Paginated inbox; filter by `status`, `automationMode`, `assignedTo`, `customerId`, or `unreadOnly=true` |
| `GET` | `/conversations/:id` | Conversation detail and current version |
| `GET` | `/conversations/:id/messages` | Paginated conversation history |
| `GET` | `/customers/:id/messages` | Paginated customer history across conversations |
| `POST` | `/conversations/:id/read` | Clear unread count |
| `POST` | `/conversations/:id/assignment` | Admin assignment or unassignment |
| `PATCH` | `/conversations/:id/status` | Open or close |
| `POST` | `/conversations/:id/takeover` | Transfer to human control and record a handoff |
| `POST` | `/conversations/:id/return-to-automation` | Close the active handoff |
| `POST` | `/conversations/:id/replies` | Send an assigned agent's manual text reply |

All state-changing requests except replies include `expectedVersion`, taken from the latest conversation response. Stale versions and invalid transitions return HTTP 409. Assignment uses `{"expectedVersion":2,"assigneeId":"<staff UUID>"}`; `null` unassigns. Takeover uses `{"expectedVersion":3,"reason":"Customer asked for help","summary":"Brief factual handoff"}`. A manual reply uses `{"body":"Hello"}` and an `Idempotency-Key` header of 8–128 letters, digits, `_`, or `-`.

The migration counts pre-existing inbound messages as unread. New incoming messages atomically increase the unread count, reopen a closed conversation, and advance its version. Marking read takes the same row lock, so a concurrent inbound message cannot silently disappear from unread state. Manual replies use the official WhatsApp client and the existing consent, customer mode, and 24-hour service-window checks. Unknown send outcomes are stored as `UNCERTAIN` and the same idempotency key will not submit a second request.

An active human takeover blocks automated outbound message reservations in PostgreSQL. Campaign jobs for that conversation are skipped with `HUMAN_TAKEOVER`. Returning control closes the handoff record. No Gemini integration is present in Phase 5.

## Leads and follow-ups

| Method | Route | Purpose |
| --- | --- | --- |
| `GET`, `POST` | `/leads` | Filtered worklist and lead creation |
| `GET` | `/leads/:id` | Lead detail and version |
| `GET` | `/leads/:id/activities` | Append-only activity timeline |
| `PATCH` | `/leads/:id/status` | Advance lifecycle or mark lost |
| `PATCH` | `/leads/:id/intent` | Change purchase intent |
| `PATCH` | `/leads/:id/assignment` | Admin assignment |
| `POST` | `/leads/:id/notes` | Add a note |
| `GET`, `POST` | `/follow-ups` | Due-date worklist and creation |
| `PATCH` | `/follow-ups/:id/schedule` | Reschedule |
| `POST` | `/follow-ups/:id/cancel` | Cancel |
| `POST` | `/follow-ups/:id/complete` | Mark completed |

Lead status follows `new → contacted → qualified → converted`; `new`, `contacted`, or `qualified` may move to `lost` with a required `lostReason`. Converted and lost leads are terminal. Conversion and loss timestamps are stored, and changes append activity records. Follow-ups store a future `dueAt` timestamp with an offset and may be rescheduled, cancelled, or completed while scheduled. The due-date worklist supports `dueBefore`. Phase 5 does not automatically send follow-up messages.

## Verification

Run `npm run test:phase5` at the repository root to apply migrations in disposable embedded PostgreSQL and execute transactional assertions. Run `npm run typecheck`, `npm run lint`, `npm test`, `npm run format:check`, and `npm run build` in `backend`. Tests use fictional customer data and mocked WhatsApp responses. No real messages are sent.
# Phase 7.5E message history and lead evidence

Both message history routes now add the same sender origin, staff sender ID, template snapshot, rendered content and completeness, lifecycle timestamps, failure code, campaign recipient, follow-up, engagement decision, and reply attribution fields. Existing descending creation-time pagination remains. Origins distinguish direct staff sends, manual replies, campaign dispatch, and automated follow-ups; legacy rows have a null origin. An AI draft sent by staff remains a staff-origin message.

Lead records can now retain a source inbound message, engagement decision, campaign recipient, and attribution method. Composite foreign keys enforce customer scope; the evidence attachment function rejects cross-customer or mismatched decision and campaign references and refuses to replace existing source attribution. Existing manually created leads retain their API behavior. Lead creation and qualification remain manual in this phase.
