# Backend manual testing guide

Phase 7.5A update (2026-12-16): the endpoint inventory below includes two marketing-restriction routes. Run `npm run test:phase7-5a` for the new forward migration in disposable PGlite. Signed inbound classifications persist global revocations or marketing opt-outs/holds atomically with the inbound message. See [WhatsApp restrictions](whatsapp.md#supported-restriction-language-and-limits) and [customer consent](customers.md) for supported phrases, evidence, ordering, and resolution. Earlier Phase 0–7 test results in this guide are historical reports, not Phase 7.5A verification.

Scope: static inspection of the registered Express app, source modules, SQL migrations, configuration, and tests on 2026-12-14. No database, API, or external service was contacted for this audit. Use only synthetic customers unless separately authorized for real contact. Examples use placeholders or fictional numbers.

## 1. Implementation status

Phases 0–7 have code for HTTP foundation, Supabase staff auth, customers and consent, WhatsApp webhooks/sending, campaigns, conversations and CRM, Gemini and verified knowledge, and engagement memory/decisions/follow-up dispatch. The backend and worker are separate entry points. The seven numbered SQL migrations exist; there is also an empty `20261213004013_new-migration.sql`.

Partial/live-unverified areas: no hosted or local running Supabase, Meta, or Gemini integration was exercised in the recorded phase checks. Phase 5 manual follow-ups remain CRM tasks; only Phase 7 customer-requested engagement follow-ups create outbound jobs. Gemini reply drafts need staff review. Mock template retrieval returns an empty list, so mock template/campaign tests need a manually provisioned approved local template fixture. No API creates approved template fixtures directly.

Missing: Phase 8 KPI and analytics APIs, metrics aggregation endpoints, dashboard API, and frontend. No analytics router is mounted. No real-service end-to-end result is verified by source inspection.

## 2. Complete API endpoint inventory

**73 registered method/path endpoints.** Foundation: 1; Auth: 2; Customers: 16; WhatsApp: 4; Campaigns: 12; Conversations: 10; CRM: 13; Knowledge: 6; AI: 5; Engagement: 4. Counts include webhook methods and each route-loop expansion. All paths include the mounted `/api/v1` prefix. Query names shown without values are optional unless noted. All JSON examples are valid JSON; CSV and Meta webhook bodies are identified separately. UUIDs in request examples are illustrative; replace related IDs with records created during your test sequence. For `PUT /customers/:id`, the example contains all required fields after defaults. Successful response examples are schematic.

Unless specified below: protected routes may return 400 (invalid input), 401 (missing/invalid bearer), 403 (role or active profile), 404 (missing record), 409 (state/version/duplicate conflict), 503 (dependency unavailable), and 500 (unexpected error). Body parsing may return 413 or 415. The shared error envelope is `{"error":{"code":"<code>","message":"<safe message>","details":[],"requestId":"<id>"}}`; `details` may be omitted. Response examples are structural illustrations; IDs and timestamps vary.

### Foundation (1)

| Method and full URL path | Purpose | Auth / role | Path params | Query params | Body example | Success | Response shape | Errors | Prerequisites |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `GET /api/v1/health` | Process liveness | Public | — | — | — | 200 | `{"status":"ok"}` | Common errors | API process |

### Auth (2)

| Method and full URL path | Purpose | Auth / role | Path params | Query params | Body example | Success | Response shape | Errors | Prerequisites |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `GET /api/v1/auth/me` | Current active staff profile | Admin, agent | — | — | — | 200 | `{"staff":{"userId":"<uuid>","displayName":"Test Agent","role":"agent"}}` | Common errors | Supabase Auth and active `staff_profiles` row |
| `GET /api/v1/admin/access` | Role check | Admin | — | — | — | 200 | `{"access":"admin"}` | Common errors | Supabase Auth and active `staff_profiles` row |

### Customers (14)

| Method and full URL path | Purpose | Auth / role | Path params | Query params | Body example | Success | Response shape | Errors | Prerequisites |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `GET /api/v1/customers` | Filtered customer list | Admin, agent | — | page,pageSize,search,status,tag,segmentId,interest,consent,sort,order | — | 200 | `{"items":[],"total":0,"page":1,"pageSize":25}` | Common errors | Supabase Auth, service key, migrations 1–2 |
| `POST /api/v1/customers` | Create customer | Admin | — | — | `{"phone":"+12025550123","displayName":"Test Mira","isTest":true}` | 201 | `{"customer":{"id":"<uuid>","phone_e164":"+12025550123"}}` | Common errors | Supabase Auth, service key, migrations 1–2 |
| `POST /api/v1/customers/import` | CSV import | Admin | — | defaultCountry,isTest | `text/csv; phone,display_name\n2025550123,Test Mira` | 200 | `{"created":1,"duplicates":[]}` | 400, 409, 413, 415 | text/csv; 500 rows max |
| `GET /api/v1/customers/:id` | Customer detail | Admin, agent | `id` UUID | — | — | 200 | `{"customer":{"id":"<uuid>"}}` | Common errors | Supabase Auth, service key, migrations 1–2 |
| `PUT /api/v1/customers/:id` | Replace customer fields | Admin | `id` UUID | — | `{"phone":"+12025550123","displayName":"Test Mira","status":"active","isTest":true}` | 200 | `{"customer":{"id":"<uuid>","status":"active"}}` | Common errors | Supabase Auth, service key, migrations 1–2 |
| `DELETE /api/v1/customers/:id` | Archive customer | Admin | `id` UUID | — | — | 204 | `No body` | Common errors | Supabase Auth, service key, migrations 1–2 |
| `GET /api/v1/customers/:id/activities` | Customer activity | Admin, agent | `id` UUID | page,pageSize | — | 200 | `{"items":[],"total":0}` | Common errors | Supabase Auth, service key, migrations 1–2 |
| `GET /api/v1/customers/:id/consent` | Consent history | Admin, agent | `id` UUID | — | — | 200 | `{"events":[]}` | Common errors | Supabase Auth, service key, migrations 1–2 |
| `POST /api/v1/customers/:id/consent` | Append consent event | Admin for grant; admin, agent for revoke | `id` UUID | — | `{"decision":"revoked","source":"customer_request","evidenceReference":"<evidence-id>","occurredAt":"2027-01-15T10:00:00+05:30"}` | 201 | `{"eventId":1}` | 400, 403, 404, 409 | Customer; evidence; admin for grant |
| `GET /api/v1/customers/:id/marketing-restrictions` | Review marketing opt-outs and holds | Admin, agent | `id` UUID | — | — | 200 | `{"restrictions":[]}` | 401, 403, 404, 503 | Phase 7.5A migration |
| `POST /api/v1/customers/:id/marketing-restrictions/:restrictionId/resolve` | Resolve with audit reason | Admin | Both UUIDs | — | `{"reason":"Customer confirmed preference"}` | 200 | `{"restriction":{"status":"resolved"}}` | 400, 401, 403, 404, 409, 503 | Active restriction; Phase 7.5A migration |
| `GET /api/v1/segments` | List static segments | Admin, agent | — | — | — | 200 | `{"segments":[]}` | Common errors | Supabase Auth, service key, migrations 1–2 |
| `GET /api/v1/tags` | List tags | Admin, agent | — | — | — | 200 | `{"tags":[]}` | Common errors | Supabase Auth, service key, migrations 1–2 |
| `POST /api/v1/segments` | Create segment | Admin | — | — | `{"name":"Test prospects","description":"Synthetic","status":"active"}` | 201 | `{"segment":{"id":"<uuid>"}}` | Common errors | Supabase Auth, service key, migrations 1–2 |
| `PUT /api/v1/segments/:id` | Replace segment | Admin | `id` UUID | — | `{"name":"Test prospects","description":"Synthetic","status":"active"}` | 200 | `{"segment":{"id":"<uuid>"}}` | Common errors | Supabase Auth, service key, migrations 1–2 |
| `PUT /api/v1/customers/:id/segments` | Replace memberships | Admin | `id` UUID | — | `{"segmentIds":["20000000-0000-4000-8000-000000000001"]}` | 200 | `{"customer":{"id":"<uuid>"}}` | Common errors | Supabase Auth, service key, migrations 1–2 |

### WhatsApp (4)

| Method and full URL path | Purpose | Auth / role | Path params | Query params | Body example | Success | Response shape | Errors | Prerequisites |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `GET /api/v1/webhooks/whatsapp` | Meta callback challenge | Public; verify token | — | hub.mode=subscribe; hub.verify_token; hub.challenge | — | 200 | `Plain-text challenge` | 403, 503 | Verify token configured |
| `POST /api/v1/webhooks/whatsapp` | Accept and enqueue signed Meta events | Public; HMAC signature | — | — | `Meta webhook JSON; see §7` | 200 | `{"received":true}` | 400, 403, 503 | X-Hub-Signature-256, app secret, database |
| `GET /api/v1/whatsapp/templates` | Fetch and sync templates | Admin | — | — | — | 200 | `{"templates":[{"name":"<template>","status":"APPROVED"}]}` | 401, 403, 503, 502 | Business account ID; Meta or mock client; database |
| `POST /api/v1/whatsapp/messages` | Send text or approved template | Admin, agent | — | — | `{"type":"template","customerId":"10000000-0000-4000-8000-000000000001","templateId":"20000000-0000-4000-8000-000000000001","components":[]}` | 201 | `{"messageId":"<uuid>","mode":"mock"}` | 400, 401, 403, 409, 502, 503 | Idempotency-Key; phone ID; eligible customer, consent, template/window |

### Campaigns (12)

| Method and full URL path | Purpose | Auth / role | Path params | Query params | Body example | Success | Response shape | Errors | Prerequisites |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `GET /api/v1/campaigns` | List campaigns | Admin | — | page,pageSize | — | 200 | `{"items":[],"total":0}` | Common errors | Supabase, approved marketing template, active segment; worker for dispatch |
| `POST /api/v1/campaigns` | Create draft | Admin | — | — | `{"name":"Test campaign","segmentId":"10000000-0000-4000-8000-000000000001","templateId":"20000000-0000-4000-8000-000000000001","parameterMap":{}}` | 201 | `{"id":"<uuid>"}` | Common errors | Supabase, approved marketing template, active segment; worker for dispatch |
| `GET /api/v1/campaigns/:id` | Campaign detail | Admin | `id` UUID | — | — | 200 | `{"id":"<uuid>","status":"draft"}` | Common errors | Supabase, approved marketing template, active segment; worker for dispatch |
| `PUT /api/v1/campaigns/:id` | Replace draft | Admin | `id` UUID | — | `{"name":"Test campaign","segmentId":"10000000-0000-4000-8000-000000000001","templateId":"20000000-0000-4000-8000-000000000001","parameterMap":{},"relevanceTopic":"chairs"}` | 200 | `{"id":"<uuid>"}` | Common errors | Supabase, approved marketing template, active segment; worker for dispatch |
| `DELETE /api/v1/campaigns/:id` | Delete draft | Admin | `id` UUID | — | — | 204 | `No body` | Common errors | Supabase, approved marketing template, active segment; worker for dispatch |
| `GET /api/v1/campaigns/:id/preview` | Read-only eligibility preview | Admin | `id` UUID | — | — | 200 | `{"eligibleNow":0,"engagementSuppressedNow":0}` | Common errors | Supabase, approved marketing template, active segment; worker for dispatch |
| `GET /api/v1/campaigns/:id/dry-run` | Read-only eligibility preview | Admin | `id` UUID | — | — | 200 | `{"eligibleNow":0,"engagementSuppressedNow":0}` | Common errors | Supabase, approved marketing template, active segment; worker for dispatch |
| `GET /api/v1/campaigns/:id/recipients` | Recipient outcomes | Admin | `id` UUID | page,pageSize | — | 200 | `{"items":[],"total":0}` | Common errors | Supabase, approved marketing template, active segment; worker for dispatch |
| `POST /api/v1/campaigns/:id/schedule` | Snapshot and schedule recipients | Admin | `id` UUID | — | `{"scheduledAt":"2027-01-15T10:00:00+05:30"}` | 200 | `{"recipientCount":0}` | 400, 409, 503 | Draft; future time; phone ID; approved marketing template |
| `POST /api/v1/campaigns/:id/pause` | pause campaign | Admin | `id` UUID | — | — | 200 | `{"status":"paused"}` | Common errors | Supabase, approved marketing template, active segment; worker for dispatch |
| `POST /api/v1/campaigns/:id/resume` | resume campaign | Admin | `id` UUID | — | — | 200 | `{"status":"scheduled"}` | Common errors | Supabase, approved marketing template, active segment; worker for dispatch |
| `POST /api/v1/campaigns/:id/cancel` | cancel campaign | Admin | `id` UUID | — | — | 200 | `{"status":"cancelled"}` | Common errors | Supabase, approved marketing template, active segment; worker for dispatch |

### Conversations (10)

| Method and full URL path | Purpose | Auth / role | Path params | Query params | Body example | Success | Response shape | Errors | Prerequisites |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `GET /api/v1/conversations` | Inbox | Admin, agent | — | page,pageSize,status,automationMode,assignedTo,customerId,unreadOnly | — | 200 | `{"items":[],"total":0}` | Common errors | Supabase; webhook data for history; WhatsApp setup for replies |
| `GET /api/v1/conversations/:id` | Conversation detail | Admin, agent | `id` UUID | — | — | 200 | `{"id":"<uuid>","version":1}` | Common errors | Supabase; webhook data for history; WhatsApp setup for replies |
| `GET /api/v1/conversations/:id/messages` | Message history | Admin, agent | `id` UUID | page,pageSize | — | 200 | `{"items":[],"total":0}` | Common errors | Supabase; webhook data for history; WhatsApp setup for replies |
| `GET /api/v1/customers/:id/messages` | Customer message history | Admin, agent | `id` UUID | page,pageSize | — | 200 | `{"items":[],"total":0}` | Common errors | Supabase; webhook data for history; WhatsApp setup for replies |
| `POST /api/v1/conversations/:id/read` | Clear unread count | Admin, agent | `id` UUID | — | `{"expectedVersion":1}` | 200 | `{"id":"<uuid>","version":2}` | Common errors | Supabase; webhook data for history; WhatsApp setup for replies |
| `POST /api/v1/conversations/:id/assignment` | Assign agent | Admin | `id` UUID | — | `{"expectedVersion":1,"assigneeId":"10000000-0000-4000-8000-000000000001"}` | 200 | `{"id":"<uuid>","assigned_to":"<uuid>"}` | Common errors | Supabase; webhook data for history; WhatsApp setup for replies |
| `PATCH /api/v1/conversations/:id/status` | Open or close | Admin, agent | `id` UUID | — | `{"expectedVersion":1,"status":"closed"}` | 200 | `{"id":"<uuid>","status":"closed"}` | Common errors | Supabase; webhook data for history; WhatsApp setup for replies |
| `POST /api/v1/conversations/:id/takeover` | Human handoff | Admin, agent | `id` UUID | — | `{"expectedVersion":1,"reason":"Requested","summary":"Test summary"}` | 200 | `{"id":"<uuid>","automation_mode":"human"}` | Common errors | Supabase; webhook data for history; WhatsApp setup for replies |
| `POST /api/v1/conversations/:id/return-to-automation` | End handoff | Admin, agent | `id` UUID | — | `{"expectedVersion":1}` | 200 | `{"id":"<uuid>","automation_mode":"auto"}` | Common errors | Supabase; webhook data for history; WhatsApp setup for replies |
| `POST /api/v1/conversations/:id/replies` | Manual text reply | Admin, agent | `id` UUID | — | `{"body":"Hello from test agent"}` | 201 | `{"messageId":"<uuid>","mode":"mock"}` | 400, 409, 502, 503 | Idempotency-Key; assigned/open conversation; 24h window; consent; phone ID |

### CRM (13)

| Method and full URL path | Purpose | Auth / role | Path params | Query params | Body example | Success | Response shape | Errors | Prerequisites |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `GET /api/v1/leads` | Lead worklist | Admin, agent | — | page,pageSize,customerId,status,intent,assignedTo | — | 200 | `{"items":[],"total":0}` | Common errors | Supabase and relevant customer/lead records |
| `POST /api/v1/leads` | Create lead | Admin, agent | — | — | `{"customerId":"10000000-0000-4000-8000-000000000001","purchaseIntent":"unknown"}` | 201 | `{"id":"<uuid>","status":"new","version":1}` | Common errors | Supabase and relevant customer/lead records |
| `GET /api/v1/leads/:id` | Lead detail | Admin, agent | `id` UUID | — | — | 200 | `{"id":"<uuid>","version":1}` | Common errors | Supabase and relevant customer/lead records |
| `GET /api/v1/leads/:id/activities` | Lead timeline | Admin, agent | `id` UUID | page,pageSize | — | 200 | `{"items":[],"total":0}` | Common errors | Supabase and relevant customer/lead records |
| `PATCH /api/v1/leads/:id/status` | Advance lead lifecycle | Admin, agent | `id` UUID | — | `{"expectedVersion":1,"status":"contacted"}` | 200 | `{"id":"<uuid>","status":"contacted"}` | Common errors | Supabase and relevant customer/lead records |
| `PATCH /api/v1/leads/:id/intent` | Set purchase intent | Admin, agent | `id` UUID | — | `{"expectedVersion":1,"purchaseIntent":"high"}` | 200 | `{"id":"<uuid>","purchase_intent":"high"}` | Common errors | Supabase and relevant customer/lead records |
| `PATCH /api/v1/leads/:id/assignment` | Assign lead | Admin | `id` UUID | — | `{"expectedVersion":1,"assigneeId":"10000000-0000-4000-8000-000000000001"}` | 200 | `{"id":"<uuid>","assigned_to":"<uuid>"}` | Common errors | Supabase and relevant customer/lead records |
| `POST /api/v1/leads/:id/notes` | Append note | Admin, agent | `id` UUID | — | `{"expectedVersion":1,"note":"Synthetic note"}` | 200 | `{"id":"<uuid>","version":2}` | Common errors | Supabase and relevant customer/lead records |
| `GET /api/v1/follow-ups` | Follow-up worklist | Admin, agent | — | page,pageSize,customerId,leadId,status,assignedTo,dueBefore | — | 200 | `{"items":[],"total":0}` | Common errors | Supabase and relevant customer/lead records |
| `POST /api/v1/follow-ups` | Create manual follow-up | Admin, agent | — | — | `{"customerId":"10000000-0000-4000-8000-000000000001","reason":"Test call","dueAt":"2027-01-15T10:00:00+05:30"}` | 201 | `{"id":"<uuid>","status":"scheduled"}` | Common errors | Supabase and relevant customer/lead records |
| `PATCH /api/v1/follow-ups/:id/schedule` | Reschedule | Admin, agent | `id` UUID | — | `{"expectedVersion":1,"dueAt":"2027-01-15T10:00:00+05:30"}` | 200 | `{"id":"<uuid>","due_at":"<timestamp>"}` | Common errors | Supabase and relevant customer/lead records |
| `POST /api/v1/follow-ups/:id/cancel` | cancel follow-up | Admin, agent | `id` UUID | — | `{"expectedVersion":1}` | 200 | `{"id":"<uuid>","status":"cancelled"}` | Common errors | Supabase and relevant customer/lead records |
| `POST /api/v1/follow-ups/:id/complete` | complete follow-up | Admin, agent | `id` UUID | — | `{"expectedVersion":1}` | 200 | `{"id":"<uuid>","status":"completed"}` | Common errors | Supabase and relevant customer/lead records |

### Knowledge (6)

| Method and full URL path | Purpose | Auth / role | Path params | Query params | Body example | Success | Response shape | Errors | Prerequisites |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `GET /api/v1/knowledge` | List articles | Admin | — | page,pageSize,status,language | — | 200 | `{"items":[],"total":0}` | Common errors | Supabase and admin profile |
| `POST /api/v1/knowledge` | Create draft | Admin | — | — | `{"articleKey":"test_hours","language":"en","title":"Test hours","body":"Synthetic business hours.","sourceReference":"<verified-source>"}` | 201 | `{"id":"<uuid>","status":"draft","version":1}` | Common errors | Supabase and admin profile |
| `GET /api/v1/knowledge/:id` | Article detail | Admin | `id` UUID | — | — | 200 | `{"id":"<uuid>","status":"draft"}` | Common errors | Supabase and admin profile |
| `PUT /api/v1/knowledge/:id` | Replace article; revoke verification | Admin | `id` UUID | — | `{"articleKey":"test_hours","language":"en","title":"Test hours","body":"Synthetic business hours.","sourceReference":"<verified-source>","expectedVersion":1}` | 200 | `{"id":"<uuid>","version":2}` | Common errors | Supabase and admin profile |
| `POST /api/v1/knowledge/:id/verify` | verify article | Admin | `id` UUID | — | `{"expectedVersion":1}` | 200 | `{"id":"<uuid>","status":"verified"}` | Common errors | Supabase and admin profile |
| `POST /api/v1/knowledge/:id/archive` | archive article | Admin | `id` UUID | — | `{"expectedVersion":1}` | 200 | `{"id":"<uuid>","status":"archived"}` | Common errors | Supabase and admin profile |

### AI (5)

| Method and full URL path | Purpose | Auth / role | Path params | Query params | Body example | Success | Response shape | Errors | Prerequisites |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `POST /api/v1/ai/conversations/:id/classify` | Gemini classify advisory | Admin, agent | `id` UUID | — | `{}` | 200 | `{"intent":"pricing","language":"en","confidence":0.8,"rationale":"<reason>","evidenceMessageIds":["<uuid>"],"advisory":true}` | 400, 404, 422, 429, 502, 503, 504 | Persisted conversation; Gemini key/model; verified knowledge for factual draft |
| `POST /api/v1/ai/conversations/:id/draft-reply` | Gemini draft-reply advisory | Admin, agent | `id` UUID | — | `{}` | 200 | `{"kind":"clarify","language":"en","draftText":"Automated assistant: <draft>","citationIds":[],"sources":[],"needsHumanReview":true}` | 400, 404, 422, 429, 502, 503, 504 | Persisted conversation; Gemini key/model; verified knowledge for factual draft |
| `POST /api/v1/ai/conversations/:id/summary` | Gemini summary advisory | Admin, agent | `id` UUID | — | `{}` | 200 | `{"summary":"<summary>","keyPoints":[],"openQuestions":[],"evidenceMessageIds":["<uuid>"],"advisory":true}` | 400, 404, 422, 429, 502, 503, 504 | Persisted conversation; Gemini key/model; verified knowledge for factual draft |
| `POST /api/v1/ai/conversations/:id/extract` | Gemini extract advisory | Admin, agent | `id` UUID | — | `{}` | 200 | `{"items":[{"kind":"interest","value":"chairs","sourceMessageId":"<uuid>"}],"advisory":true}` | 400, 404, 422, 429, 502, 503, 504 | Persisted conversation; Gemini key/model; verified knowledge for factual draft |
| `POST /api/v1/ai/leads/:id/qualification` | Advisory lead qualification | Admin, agent | `id` UUID | — | `{}` | 200 | `{"purchaseIntent":"high","suggestedStatus":null,"rationale":"<reason>","evidenceMessageIds":["<uuid>"],"advisory":true}` | 400, 404, 422, 429, 502, 503, 504 | Lead/conversation; Gemini key/model |

### Engagement (4)

| Method and full URL path | Purpose | Auth / role | Path params | Query params | Body example | Success | Response shape | Errors | Prerequisites |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `POST /api/v1/engagement/conversations/:id/process` | Decide latest inbound action | Admin, agent | `id` UUID | — | `{}` | 200 | `{"id":"<uuid>","action":"none","reason_codes":["CONSENT_REQUIRED"],"status":"planned"}` | 400, 404, 409, 503 | Latest inbound; database; Gemini; optional approved utility template |
| `POST /api/v1/engagement/conversations/:id/memory/refresh` | Extract cited memories | Admin, agent | `id` UUID | — | `{}` | 200 | `{"stored":1}` | 400, 404, 503 | Conversation; database; Gemini |
| `GET /api/v1/engagement/conversations/:id/decisions` | Decision history | Admin, agent | `id` UUID | — | — | 200 | `[{"id":"<uuid>","action":"none","reason_codes":["CONSENT_REQUIRED"]}]` | 404, 503 | Database |
| `GET /api/v1/engagement/customers/:id/memories` | Source-backed memories | Admin, agent | `id` UUID | — | — | 200 | `[{"id":"<uuid>","kind":"interest","source_message_id":"<uuid>"}]` | 404, 503 | Database |

### Additional request rules

- `POST /whatsapp/messages` accepts either `{"type":"text","customerId":"10000000-0000-4000-8000-000000000001","body":"Hello"}` or the template example above. `components` defaults to `[]`. New sends return 201; an identical idempotency key returns 200 with `duplicate:true`. Manual replies also return 200 for a duplicate or 202 with `outcome:"uncertain"`.
- `Idempotency-Key` is required for direct WhatsApp sends and conversation replies: 8–128 ASCII letters, digits, underscore, or hyphen. Do not reuse a key for changed input.
- `POST /customers/import` uses `Content-Type: text/csv`, not JSON; the body example in the table is CSV. Required columns: `phone,display_name`. Optional: `preferred_language,tags,interests`; 500 rows and 200 KB maximum.
- Customer create/replace: required `phone`, `displayName`; optional `defaultCountry` (two-letter code), `preferredLanguage` (en/hi/hinglish/null), `isTest`, `preferences`, `interests`, `tags`; replace additionally requires `status`. Segment bodies require `name`; optional `description`, `status`.
- Campaign create/replace requires `name`, `segmentId`, `templateId`; optional `parameterMap` and `relevanceTopic`. `parameterMap` maps numbered body placeholders to `display_name` or `phone_e164`. Scheduling time must be future.
- CRM mutations require the current positive `expectedVersion` except creation. Lead `lost` status requires `lostReason`; status progression is enforced in SQL. Conversation mutations enforce assignment/version rules in SQL.
- All AI and engagement POST endpoints shown with `{}` require an empty object; AI routes also accept no parsed body. The response examples reflect representative branches, not guaranteed model content.

## 3. Environment configuration

Backend values come from `backend/src/config/env.ts` and `backend/.env.example`. Empty lines in the example are placeholders; no actual `.env` values were read. “Conditional” means the process can start without the variable but a feature is unavailable or validation requires it under the stated condition.

| Variable | Purpose and default | Mandatory | Obtain / configure | Mock / live |
| --- | --- | --- | --- | --- |
| `NODE_ENV` | development/test/production; development | No | Set deployment mode | Both |
| `HOST` | Bind address; 127.0.0.1 | No | Choose local/interface address | Both |
| `PORT` | HTTP port; 3000 | No | Choose free port | Both |
| `CORS_ORIGINS` | Comma-separated HTTP(S) origins; empty | No | Frontend origin, no path/trailing slash | Both |
| `LOG_LEVEL` | debug/info/warn/error; info | No | Choose log verbosity | Both |
| `SUPABASE_URL` | Auth/PostgREST URL | Conditional: production, any Supabase key, worker | Supabase project or `supabase status` | Both |
| `SUPABASE_PUBLISHABLE_KEY` | Auth verification and caller-RLS profile query | Conditional: production or URL set | Supabase API settings / local status; publishable or legacy anon key | Both |
| `SUPABASE_SECRET_KEY` | Server/worker repositories and RPCs | Conditional: production, worker, operational APIs | Supabase API settings; server only; secret or legacy service-role key | Both |
| `WHATSAPP_MODE` | mock/live; mock | No | Set explicitly for live | Both |
| `WHATSAPP_GRAPH_VERSION` | Graph path version; v27.0 | No | Set supported Meta Graph version | Live |
| `WHATSAPP_PHONE_NUMBER_ID` | Outbound sender ID | Conditional: send/schedule; required in live mode | Meta WhatsApp API setup; a numeric placeholder suffices for mock | Both |
| `WHATSAPP_BUSINESS_ACCOUNT_ID` | Template account and matching | Conditional: template sync; required in live mode | Meta Business Account | Both |
| `WHATSAPP_ACCESS_TOKEN` | Official Graph API bearer | Required in live mode | Meta app/system user token; server only | Live |
| `META_WEBHOOK_VERIFY_TOKEN` | GET challenge comparison | Conditional for webhook GET; required in live mode | Generate private token and enter same in Meta callback setup | Both |
| `META_APP_SECRET` | POST HMAC SHA-256 verification | Conditional for webhook POST; required in live mode | Meta app settings | Both |
| `WHATSAPP_LIVE_SEND_ENABLED` | Extra startup gate; false | Must be true in live mode | Set only after authorization | Live |
| `CAMPAIGN_DAILY_SEND_LIMIT` | Shared UTC-day reservation cap; 1000 | No | Business-approved limit | Both |
| `CAMPAIGN_CUSTOMER_COOLDOWN_HOURS` | Customer send cooldown; 24 | No | Business policy | Both |
| `ENGAGEMENT_FOLLOW_UP_TEMPLATE_ID` | Approved utility template UUID | Conditional for automatic follow-up | Existing local `whatsapp_templates.id` | Both |
| `ENGAGEMENT_LIVE_SEND_ENABLED` | Phase 7 live engagement gate; false | Conditional to dispatch live engagement follow-ups | Enable only after authorization | Live |
| `ENGAGEMENT_CUSTOMER_DAILY_CAP` | Engagement per-customer cap; 3 | No | Business policy | Both |
| `GEMINI_API_KEY` | Enables AI service | Conditional for AI/engagement | Google AI API key; server only | Live Gemini; tests inject mocks |
| `GEMINI_MODEL` | Model identifier; no default | Required when Gemini key set | Select accessible model in Google AI account | Live Gemini; tests inject mocks |
| `GEMINI_TIMEOUT_MS` | Provider timeout; 12000 | No | Tune within 1000–60000 ms | Live Gemini |

The running server has **no environment switch for a mock Gemini provider**. Tests inject a fake `AiJsonClient`; a normal local server with no Gemini key returns 503 on AI/engagement endpoints.

## 4. Local startup instructions

Node `^22.13.0` (22.13 or later within 22.x) and npm. From repository root, install with `cd backend; npm ci`; copy the template with `Copy-Item .env.example .env` and fill placeholders privately. For SQL integration tests, root dependencies require `npm ci` at root as well. Supabase CLI, Docker, PostgreSQL client `psql`, a disposable Supabase project, and migrations are required for real PostgREST/worker tests. The repository has no `supabase/config.toml` in the inspected file inventory; `supabase init` is a prerequisite for a new local stack. The supported local commands described in repository docs are `supabase start`, `supabase status`, `supabase migration up`. Initial local setup applies `supabase/seed.sql`; for a hosted test project, apply the versioned migrations with Supabase tooling and seed only if desired. This guide did not run migrations.

In `backend/`: `npm run dev` (source watch), or `npm run build` then `npm start`; separate terminal: `npm run worker` after build and database config. Default URL `http://127.0.0.1:3000/api/v1/health` returns `{"status":"ok"}`. Scripts: `dev`, `start`, `worker`, `typecheck`, `lint`, `test`, `build`, `format`, `format:check`. Root scripts: `test:phase4` through `test:phase7`. No migration or seed npm script exists.

## 5. Authentication testing

Create a disposable user in Supabase Auth (local Studio Authentication or a test project). Copy its Auth UUID. A trusted database administrator provisions an active row, for example `insert into public.staff_profiles (user_id,display_name,role) values ('<auth-user-uuid>','Test Agent','agent');`. Roles are `admin` and `agent`, stored in `staff_profiles`; JWT claims alone do not assign app roles. The API calls Supabase `auth.getUser(token)`, then reads the caller's active profile through RLS. A disabled or missing profile receives 403. Obtain an access token by signing in the test user through Supabase Auth, then set Postman bearer auth to `<access-token>`; never use the publishable or secret project key as the bearer token. Test `GET /api/v1/auth/me` and agent 403 at `GET /api/v1/admin/access`. Admin profiles should be provisioned only through trusted DB administration. The API has no sign-up/login or staff-role assignment endpoint.

## 6. Database inventory

Migration order and primary additions:

| Migration | Objects |
| --- | --- |
| `20261213000100_database_foundation.sql` | Core tables, keys/indexes, RLS and grants |
| `20261213000200_customer_management.sql` | Preferences, activities, customer/consent/segment RPCs |
| `20261213000300_whatsapp_webhooks.sql` | Webhook queue, event processing, send reservation/status RPCs |
| `20261213000400_campaign_scheduling.sql` | Campaign snapshot, preview, claim/dispatch/retry RPCs |
| `20261213000500_conversations_crm.sql` | Conversation tracking/takeover and CRM state RPCs |
| `20261213000600_ai_knowledge.sql` | Verified knowledge lifecycle RPCs |
| `20261213000700_intelligent_engagement.sql` | Memory sources/decisions, follow-up jobs, engagement suppression |
| `20261213004013_new-migration.sql` | Empty file; no schema change |

**24 implemented public tables:**

| Area | Tables and key relationships / testing purpose |
| --- | --- |
| Staff | `staff_profiles`: Auth user UUID, active status, admin/agent role. |
| Customers and consent | `customers`: unique E.164 phone; `communication_consent_events`: append-only effective WhatsApp grants/revocations; `customer_preferences`: interests/preferences by customer; `customer_activities`: creation/edit/import/archive timeline. |
| Targeting | `tags`, `customer_tags`: tag definitions/membership; `segments`, `segment_customers`: static audience/membership. |
| Templates/campaigns | `whatsapp_templates`: business account, provider template, category/language/approval; `campaigns`: segment/template/relevance topic; `campaign_recipients`: frozen audience, per-recipient outcome and linked message. |
| Conversations | `conversations`: customer/business number, status, assignment, version, unread count, mode; `conversation_handoffs`: open/closed human handoff; `messages`: inbound/outbound, provider ID, delivery state, template/recipient linkage. |
| CRM | `leads`: customer, assignee, status/intent/conversion; `lead_activities`: append-only changes; `follow_ups`: due tasks, optional lead, Phase 7 source/template fields. |
| Work and AI | `jobs`: type, idempotency key, payload, due time, lease/attempt/status; `customer_memories`: typed customer facts; `customer_memory_sources`: cited message links; `engagement_decisions`: one decision per source inbound message; `knowledge_articles`: draft/verified/archive and version. |
| Webhooks | `webhook_events`: provider-scoped dedupe keys, normalized payload, state. |

All app tables have RLS enabled. The only `authenticated` direct-table policy is `staff_read_own_active_profile` on `staff_profiles`; it permits an active user to select their own active profile. Operational tables are accessed via server `service_role` grants and selected security-definer RPCs after Express authorization. `anon` has no direct operational grants. Consent and lead activity records are append-only for the service role. Exercise profile and direct-access checks in SQL tests.

Relevant functions: `save_customer`, `record_customer_consent`, `set_customer_segments`, `list_customers`, `archive_customer`; `enqueue_whatsapp_events`, `claim_whatsapp_job`, `complete_whatsapp_job`, `fail_whatsapp_job`, `reserve_whatsapp_message`, `complete_whatsapp_send`; `save_campaign`, `preview_campaign`, `schedule_campaign`, `change_campaign_status`, `delete_campaign`, `claim_campaign_job`, `prepare_campaign_send`, `finish_campaign_send`, `fail_campaign_job`; `change_conversation`, `reserve_conversation_reply`, `record_uncertain_reply`, `create_lead`, `change_lead`, `create_follow_up`, `change_follow_up`; `save_knowledge_article`, `change_knowledge_article`; `apply_engagement_decision`, `claim_engagement_follow_up_job`, `prepare_engagement_follow_up`, `finish_engagement_follow_up`, `fail_engagement_follow_up`, `save_campaign_with_relevance`, `preview_campaign_with_engagement`. Phase 5/7 wrapper functions add takeover and engagement checks to campaign reservation. Private triggers track inbound unread state, block automated takeover sends, and cancel stale engagement follow-ups.

`supabase/seed.sql` adds two fictional test customers, one revoked consent event, one demo tag and segment, and membership. It adds **no consent grant, Auth user, staff profile, approved template, or conversation**. Use explicit test fixtures for those.

## 7. WhatsApp integration

Meta GET callback: `/api/v1/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=<verify-token>&hub.challenge=<challenge>`; exact match echoes plain text. POST callback accepts `application/json` raw bytes, checks `X-Hub-Signature-256: sha256=<hex HMAC>` using `META_APP_SECRET` and timing-safe comparison before JSON parse, then enqueues recognized events before 200. Configure a public HTTPS callback, verify token, app secret, WhatsApp Business Account/phone IDs, access token, and subscribe the `messages` field in Meta. A Meta test recipient number must be added/verified in the Meta test setup for live API calls; the app itself has no `TEST_NUMBER` environment variable. Use the configured `WHATSAPP_PHONE_NUMBER_ID` as sender and customer E.164 as recipient.

The parser handles inbound `messages` and `statuses` for sent/delivered/read/failed under a `messages` field; it ignores other webhook fields. Inbound text stores its body; non-text types are normalized with message type and no text body. Incoming unknown numbers create customers with no consent. Exact STOP, UNSUBSCRIBE, or OPT OUT text creates a revocation event. Webhook event keys and provider IDs prevent replay duplicates. The worker applies status updates without regressing delivery state; out-of-order status-to-send linkage is retried.

Outbound staff API sends text within the 24-hour inbound service window or an approved template. SQL checks active customer, effective consent, mode/test flag, template approval, and idempotency. Campaign dispatch uses approved marketing templates; engagement follow-up uses an approved utility template even outside the 24-hour window. The Graph client calls Meta's versioned `/messages` and `/message_templates` endpoints. Mock mode returns generated `mock-...` IDs and an empty template list, and restricts sends to `is_test=true` customers. Live mode requires credentials and `WHATSAPP_LIVE_SEND_ENABLED=true`, excludes test customers, and must only be used with authorized contacts. Message records are reserved before outbound calls; signed webhooks update delivery/read/failure state later. Direct send ambiguous errors can leave a reserved record requiring reconciliation; campaign/manual reply/follow-up paths explicitly mark uncertain outcomes without automatic resend.

A signed test POST body can be based on `{"object":"whatsapp_business_account","entry":[{"changes":[{"field":"messages","value":{"metadata":{"phone_number_id":"<phone-id>"},"messages":[{"id":"<provider-message-id>","from":"12025550101","timestamp":"<unix-seconds>","type":"text","text":{"body":"Hello"}}]}}]}]}`, signed over its exact bytes. Placeholders must be replaced with valid Meta-style values before testing.

## 8. Gemini integration

`@google/genai` `GoogleGenAI` adapter, with model set by `GEMINI_MODEL` (no hardcoded model), key `GEMINI_API_KEY`, timeout `GEMINI_TIMEOUT_MS` (default 12000). It asks for JSON schema output, validates with Zod, caps output length, uses one SDK attempt, and does not expose a tool or DB client to Gemini. The running server has no mock Gemini mode; automated tests inject a fake JSON client. Without key/model, AI routes return 503 and engagement processing/refresh return 503 after staff auth.

Trigger `classify`, `draft-reply`, `summary`, `extract` through the four AI conversation POST routes; trigger lead qualification through its lead POST route. These use persisted conversation/lead context. Drafts require relevant admin-verified `knowledge_articles` for factual answers, cite selected article IDs, carry an automated disclosure, and always require human review. When no relevant article exists, draft reply returns a safe clarification without a Gemini call. AI classification/qualification are advisory and do not mutate lead state. Phase 7 `process` uses Gemini as interpreter but deterministic policy applies the decision; `memory/refresh` extracts cited memories and a summary. Reply/clarification decisions create staff-reviewed drafts; handoff changes conversation mode; only explicit valid future-time follow-up creates a job.

Provider errors: rate limit maps to 429, timeout to 504, provider failure to 502, malformed/unsupported output to 502 (inspect response code). The engagement `process` advisor catches AI failures and creates a human handoff; memory refresh and standalone AI routes surface failures. Citation checks do not prove all output facts are correct.

## 9. Background processing

`npm run worker` runs `dist/worker.js` separately and requires Supabase URL/secret. It polls webhook jobs first, campaign jobs second, engagement follow-up jobs third; sleeps 1 second when idle and 5 seconds after an outer failure. Job records persist in PostgreSQL. Webhook intake inserts deduped events plus jobs in one transaction. SQL claim functions lease due jobs with tokens and `FOR UPDATE SKIP LOCKED`; expired leases can be reclaimed. Webhook processing persists inbound/outbound statuses. Campaign scheduling freezes segment recipients and creates one job per customer. The worker rechecks late opt-out, customer/mode, template, takeover, relevance/complaints, cooldown, and UTC-day cap at reservation. Follow-up dispatch rechecks consent, mode, conversation, template, new replies, cooldown, per-customer cap, and shared UTC cap. Retry attempts are bounded (campaign and engagement jobs have five-attempt limits); preparation errors back off exponentially, terminal failures persist, and ambiguous external outcomes remain uncertain without automatic resend. Paused/cancelled campaigns stop future claims; in-flight sends may complete. New inbound messages, opt-outs, takeover, and terminal leads cancel pending engagement follow-up jobs. Unique event, job, decision-source, and send keys prevent duplicates.

## 10. Existing automated tests

Backend command from `backend/`: `npm test` (`vitest run`). The 10 files are:

| File | Coverage / external service |
| --- | --- |
| `backend/test/health.test.ts` | Health, headers, CORS, routing, JSON errors; in-process Supertest |
| `backend/test/auth.test.ts` | Staff auth/roles/environment; mocked Supabase HTTP |
| `backend/test/customers.test.ts` | CRUD, CSV, consent, phone validation; mocked repository |
| `backend/test/whatsapp.test.ts` | Signed webhook, sends, Graph adapter; mocked repository/fetch |
| `backend/test/campaigns.test.ts` | Admin APIs and worker dispatch; mocked repository/client |
| `backend/test/conversations-crm.test.ts` | Conversation and CRM APIs, optimistic rules; mocked repositories/client |
| `backend/test/knowledge-ai-routes.test.ts` | Knowledge and AI routes; mocked services |
| `backend/test/ai.test.ts` | Grounding, multilingual output, provider failures/SDK adapter; fake client |
| `backend/test/engagement-routes.test.ts` | Engagement API authorization and validation; mocked services |
| `backend/test/engagement.test.ts` | End-to-end in-process decision/follow-up journey; fake Gemini/WhatsApp |

SQL assertions: `supabase/tests/phase1.sql` through `phase7.sql`; run against a disposable local database after migrations with `psql <connection-string> -v ON_ERROR_STOP=1 -f supabase/tests/phaseN.sql`. Root `npm run test:phase4`, `test:phase5`, `test:phase6`, and `test:phase7` use PGlite runners and apply migrations to disposable embedded PostgreSQL; they do not require live Supabase, Meta, or Gemini. No automated test in the inspected tree requires real external services. Recorded Phase 7 result in PROGRESS.md is 82 backend tests across 10 files plus passing Phase 7 SQL assertions; this audit did not rerun them. Additional checks: `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm run build` from `backend/`.

## 11. Recommended manual testing sequence

1. Prepare disposable Supabase stack; apply migrations in filename order, seed fictional customers, inspect RLS/grants and function availability. Create separate admin/agent Auth users and staff profiles. Keep secrets in local environment.
2. Start backend and worker; check health, auth/me, agent forbidden on admin/access, missing/invalid bearer behavior.
3. Test customer create/list/detail/replace/archive, tags/segments, CSV import, activities, consent grant/revoke and effective ordering. Use test customers in mock mode.
4. Configure webhook token/secret and synthetic signed callback. Verify GET challenge, bad signature rejection, duplicate inbound deduplication, unknown customer creation, STOP revocation, worker status updates and retry behavior. Do not call Meta yet.
5. Provision approved local template rows for mock testing (mock sync itself returns none). Test direct text/template sends, service-window and consent denials, idempotency, and conversation history/unread. For live Meta, use only authorized Meta test numbers and separately check provider template sync.
6. Test campaign draft, preview/dry-run, relevance suppression, schedule, recipient snapshot, worker dispatch, pause/resume/cancel, late opt-out, delivery webhooks, and cap/cooldown behavior.
7. Test assignment, takeover, manual replies, return to automation, version conflicts; then leads and manual follow-ups.
8. Add and verify synthetic knowledge articles. With a configured Gemini test project, test classification, draft, summary, extraction, qualification, missing-knowledge fallback, provider failures, and human review.
9. Test Phase 7 memory refresh, latest-inbound processing, reason codes, repeated-call idempotency, handoff, explicit timed follow-up, utility-template dispatch, cancellation by new inbound/opt-out/takeover, and uncertain send reconciliation.
10. Record outcomes against Postman requests, database rows/jobs, worker logs, and provider dashboards. Phase 8 KPI endpoints cannot be tested because none are implemented.

## 12. Known issues and audit limits

- **Critical readiness blocker:** live Supabase Auth/PostgREST, Meta, and Gemini integration has no recorded end-to-end verification. This guide was static; actual `.env` values and external account readiness were deliberately not inspected.
- **Phase 8 absent:** no KPI/analytics route, aggregation service, or dedicated Phase 8 migration.
- **Mock template gap:** `MockWhatsAppClient.getTemplates()` returns `[]`. Mock-only API calls cannot populate approved templates; seed supplies none. Campaign/template and automated follow-up manual tests need a controlled database fixture or authorized live sync.
- The extra `20261213004013_new-migration.sql` is empty. It may still appear in migration history but implements nothing.
- `README.md` opening text still says only Phases 0–1; the source and later docs contain Phases 2–7.
- The direct `POST /whatsapp/messages` error handler marks all `WhatsAppApiError` failures as failed. As with any send reservation followed by network I/O, unclear outcomes need reconciliation; the campaign/manual reply/follow-up paths have explicit uncertain handling.
- Scheduling and caps use UTC-day reservation logic; business-local contact hours/timezone policy is not implemented as a configurable send-hours check in the inspected environment schema.
- SQL service-role access bypasses RLS; Express middleware and SQL state checks are essential. Read APIs return active staff-wide worklists; assignment restrictions are applied to mutations, so confirm desired visibility before production.
- No real-service or current runtime result was established during this inspection. Follow the sequence above and record observed HTTP status, DB state, worker state, and provider receipts before treating integrations as verified.

