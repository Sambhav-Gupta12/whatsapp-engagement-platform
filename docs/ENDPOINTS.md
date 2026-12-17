# Backend endpoint quick reference

## Phase 9 Part 2 template selection

Admin-only `GET /api/v1/whatsapp/templates/stored` returns `{ "templates": [...] }` from the server-side template catalog, including local UUID `id`, `name`, `language_code`, `category`, `approval_status`, `components`, and `synced_at`. Campaign and recurrence forms use this local ID. `GET /whatsapp/templates` remains the provider sync operation. The stored endpoint does not contact Meta.

## Phase 8 analytics

Admin-only `GET /api/v1/analytics/{overview,daily-outreach,campaigns,leads,automation,follow-ups,trends}` and `GET /api/v1/analytics/campaigns/:id` provide structured KPI reports. See [analytics-api.md](analytics-api.md) for filters, contracts, metric definitions, and frontend chart mapping. The existing admin operations endpoint remains the operational health source.

## Phase 7.5I/J additions

Admin policy settings: `GET /api/v1/admin/communication-policy` returns the persisted `communication_policy_settings` row (timezone, contact days/hours, cooldown, per-customer and daily caps, version and update timestamp; no credentials). `PUT /api/v1/admin/communication-policy` accepts `{expectedVersion,timezone,contactDays,contactStart,contactEnd,proactiveCooldownHours,proactiveCustomerDailyCap,proactiveDailyCap,operationalDailyCap}`. Times are `HH:mm`; days are distinct ISO weekdays 1–7. Both require an active admin profile. PUT validates all fields, checks the persisted version atomically, increments it, and records before/after values and actor in `communication_policy_settings_audit`. A stale version returns `409 VERSION_CONFLICT`. Migration `20261216001100_policy_settings_admin.sql` is required before these endpoints are available. The database still enforces consent, opt-outs, service windows, templates and reservation policy; these endpoints do not expose deployment flags or enable live sending.

- Admin recurring campaigns: `GET` and `POST /campaigns/recurring`; `GET` and `PUT /campaigns/recurring/:id`; `POST /campaigns/recurring/:id/{pause|resume|disable}`; `GET /campaigns/recurring/:id/occurrences`. Create and replace use `name`, `segmentId`, `templateId`, `parameterMap`, optional `relevanceTopic`, `dailyTime` (`HH:mm`), `timezone`, optional `maxRecipients` (default 500), optional `startDate` and `endDate`. Replace and state changes require `expectedVersion`.
- Admin operations: `GET /admin/operations?limit=50` (limit 1–100). Returns bounded job status, sanitized reason codes, expired and deferred counts, uncertain sends, and recent recurring outcomes. It excludes message text and webhook payloads.
- Expensive AI and engagement mutation routes allow 12 and 10 requests per staff actor per minute, respectively. Direct and manual outbound routes and campaign mutations allow 20. Excess requests return HTTP 429 with `RATE_LIMITED` and `Retry-After`. Public webhook intake is unaffected.

## Phase 7.5F admin reconciliation

- `GET /api/v1/whatsapp/outcomes/uncertain` lists up to 50 unresolved outbound reservations without message body.
- `POST /api/v1/whatsapp/outcomes/:id/reconcile` accepts `{ "resolution": "accepted" | "rejected", "providerMessageId"?: string, "evidence": string }`. Acceptance requires a verified provider message ID; rejection requires external evidence. Admin only. Neither endpoint sends.

Base: `http://127.0.0.1:3000`. Every path below includes `/api/v1`. Auth means `Authorization: Bearer <Supabase staff access token>`. Webhook POST instead requires a valid `X-Hub-Signature-256`; webhook GET requires the verify token query value.

**Total: 76 endpoints.** Foundation 1; Auth 2; Customers 18; WhatsApp 5; Campaigns 12; Conversations 10; CRM 13; Knowledge 6; AI 5; Engagement 4.

| # | Module | Method | Full path | Authentication / role | Purpose |
| ---: | --- | --- | --- | --- | --- |
| 1 | Foundation | `GET` | `/api/v1/health` | Public | Process liveness |
| 2 | Auth | `GET` | `/api/v1/auth/me` | Admin, agent | Current active staff profile |
| 3 | Auth | `GET` | `/api/v1/admin/access` | Admin | Role check |
| 4 | WhatsApp | `GET` | `/api/v1/webhooks/whatsapp` | Public; verify token | Meta callback challenge |
| 5 | WhatsApp | `POST` | `/api/v1/webhooks/whatsapp` | Public; HMAC signature | Accept and enqueue signed Meta events |
| 6 | WhatsApp | `GET` | `/api/v1/whatsapp/templates` | Admin | Fetch and sync templates |
| 7 | WhatsApp | `POST` | `/api/v1/whatsapp/messages` | Admin, agent | Send text or approved template |
| 76 | WhatsApp | `GET` | `/api/v1/whatsapp/templates/stored` | Admin | List stored templates with local UUIDs for campaign selection |
| 8 | Customers | `GET` | `/api/v1/customers` | Admin, agent | Filtered customer list |
| 9 | Customers | `POST` | `/api/v1/customers` | Admin | Create customer |
| 10 | Customers | `POST` | `/api/v1/customers/import` | Admin | CSV import |
| 11 | Customers | `GET` | `/api/v1/customers/:id` | Admin, agent | Customer detail |
| 12 | Customers | `PUT` | `/api/v1/customers/:id` | Admin | Replace customer fields |
| 13 | Customers | `DELETE` | `/api/v1/customers/:id` | Admin | Archive customer |
| 14 | Customers | `GET` | `/api/v1/customers/:id/activities` | Admin, agent | Customer activity |
| 15 | Customers | `GET` | `/api/v1/customers/:id/consent` | Admin, agent | Consent history |
| 16 | Customers | `POST` | `/api/v1/customers/:id/consent` | Admin for grant; admin, agent for revoke | Append consent event |
| 17 | Customers | `GET` | `/api/v1/segments` | Admin, agent | List static segments |
| 18 | Customers | `GET` | `/api/v1/tags` | Admin, agent | List tags |
| 19 | Customers | `POST` | `/api/v1/segments` | Admin | Create segment |
| 20 | Customers | `PUT` | `/api/v1/segments/:id` | Admin | Replace segment |
| 21 | Customers | `PUT` | `/api/v1/customers/:id/segments` | Admin | Replace memberships |
| 22 | Campaigns | `GET` | `/api/v1/campaigns` | Admin | List campaigns |
| 23 | Campaigns | `POST` | `/api/v1/campaigns` | Admin | Create draft |
| 24 | Campaigns | `GET` | `/api/v1/campaigns/:id` | Admin | Campaign detail |
| 25 | Campaigns | `PUT` | `/api/v1/campaigns/:id` | Admin | Replace draft |
| 26 | Campaigns | `DELETE` | `/api/v1/campaigns/:id` | Admin | Delete draft |
| 27 | Campaigns | `GET` | `/api/v1/campaigns/:id/preview` | Admin | Read-only eligibility preview |
| 28 | Campaigns | `GET` | `/api/v1/campaigns/:id/dry-run` | Admin | Read-only eligibility preview |
| 29 | Campaigns | `GET` | `/api/v1/campaigns/:id/recipients` | Admin | Recipient outcomes |
| 30 | Campaigns | `POST` | `/api/v1/campaigns/:id/schedule` | Admin | Snapshot and schedule recipients |
| 31 | Campaigns | `POST` | `/api/v1/campaigns/:id/pause` | Admin | pause campaign |
| 32 | Campaigns | `POST` | `/api/v1/campaigns/:id/resume` | Admin | resume campaign |
| 33 | Campaigns | `POST` | `/api/v1/campaigns/:id/cancel` | Admin | cancel campaign |
| 34 | Conversations | `GET` | `/api/v1/conversations` | Admin, agent | Inbox |
| 35 | Conversations | `GET` | `/api/v1/conversations/:id` | Admin, agent | Conversation detail |
| 36 | Conversations | `GET` | `/api/v1/conversations/:id/messages` | Admin, agent | Message history |
| 37 | Conversations | `GET` | `/api/v1/customers/:id/messages` | Admin, agent | Customer message history |
| 38 | Conversations | `POST` | `/api/v1/conversations/:id/read` | Admin, agent | Clear unread count |
| 39 | Conversations | `POST` | `/api/v1/conversations/:id/assignment` | Admin | Assign agent |
| 40 | Conversations | `PATCH` | `/api/v1/conversations/:id/status` | Admin, agent | Open or close |
| 41 | Conversations | `POST` | `/api/v1/conversations/:id/takeover` | Admin, agent | Human handoff |
| 42 | Conversations | `POST` | `/api/v1/conversations/:id/return-to-automation` | Admin, agent | End handoff |
| 43 | Conversations | `POST` | `/api/v1/conversations/:id/replies` | Admin, agent | Manual text reply |
| 44 | CRM | `GET` | `/api/v1/leads` | Admin, agent | Lead worklist |
| 45 | CRM | `POST` | `/api/v1/leads` | Admin, agent | Create lead |
| 46 | CRM | `GET` | `/api/v1/leads/:id` | Admin, agent | Lead detail |
| 47 | CRM | `GET` | `/api/v1/leads/:id/activities` | Admin, agent | Lead timeline |
| 48 | CRM | `PATCH` | `/api/v1/leads/:id/status` | Admin, agent | Advance lead lifecycle |
| 49 | CRM | `PATCH` | `/api/v1/leads/:id/intent` | Admin, agent | Set purchase intent |
| 50 | CRM | `PATCH` | `/api/v1/leads/:id/assignment` | Admin | Assign lead |
| 51 | CRM | `POST` | `/api/v1/leads/:id/notes` | Admin, agent | Append note |
| 52 | CRM | `GET` | `/api/v1/follow-ups` | Admin, agent | Follow-up worklist |
| 53 | CRM | `POST` | `/api/v1/follow-ups` | Admin, agent | Create manual follow-up |
| 54 | CRM | `PATCH` | `/api/v1/follow-ups/:id/schedule` | Admin, agent | Reschedule |
| 55 | CRM | `POST` | `/api/v1/follow-ups/:id/cancel` | Admin, agent | cancel follow-up |
| 56 | CRM | `POST` | `/api/v1/follow-ups/:id/complete` | Admin, agent | complete follow-up |
| 57 | Knowledge | `GET` | `/api/v1/knowledge` | Admin | List articles |
| 58 | Knowledge | `POST` | `/api/v1/knowledge` | Admin | Create draft |
| 59 | Knowledge | `GET` | `/api/v1/knowledge/:id` | Admin | Article detail |
| 60 | Knowledge | `PUT` | `/api/v1/knowledge/:id` | Admin | Replace article; revoke verification |
| 61 | Knowledge | `POST` | `/api/v1/knowledge/:id/verify` | Admin | verify article |
| 62 | Knowledge | `POST` | `/api/v1/knowledge/:id/archive` | Admin | archive article |
| 63 | AI | `POST` | `/api/v1/ai/conversations/:id/classify` | Admin, agent | Gemini classify advisory |
| 64 | AI | `POST` | `/api/v1/ai/conversations/:id/draft-reply` | Admin, agent | Gemini draft-reply advisory |
| 65 | AI | `POST` | `/api/v1/ai/conversations/:id/summary` | Admin, agent | Gemini summary advisory |
| 66 | AI | `POST` | `/api/v1/ai/conversations/:id/extract` | Admin, agent | Gemini extract advisory |
| 67 | AI | `POST` | `/api/v1/ai/leads/:id/qualification` | Admin, agent | Advisory lead qualification |
| 68 | Engagement | `POST` | `/api/v1/engagement/conversations/:id/process` | Admin, agent | Decide latest inbound action |
| 69 | Engagement | `POST` | `/api/v1/engagement/conversations/:id/memory/refresh` | Admin, agent | Extract cited memories |
| 70 | Engagement | `GET` | `/api/v1/engagement/conversations/:id/decisions` | Admin, agent | Decision history |
| 71 | Engagement | `GET` | `/api/v1/engagement/customers/:id/memories` | Admin, agent | Source-backed memories |
| 72 | Customers | `GET` | `/api/v1/customers/:id/marketing-restrictions` | Admin, agent | Marketing opt-outs and holds with source evidence |
| 73 | Customers | `POST` | `/api/v1/customers/:id/marketing-restrictions/:restrictionId/resolve` | Admin | Resolve a restriction with an audit reason |
| 74 | Customers | `GET` | `/api/v1/customers/:id/contact-preferences` | Admin, agent | Structured contact preferences and effective defaults |
| 75 | Customers | `PUT` | `/api/v1/customers/:id/contact-preferences` | Admin | Replace structured contact preferences with audit evidence |

Each method is counted separately, including repeated paths and route loops. See [BACKEND_TESTING_GUIDE.md](BACKEND_TESTING_GUIDE.md) for payloads, responses, prerequisites, and error cases.
# Phase 7.5E message history additions

`GET /conversations/:id/messages` and `GET /customers/:id/messages` expose matching additive fields: `sender_origin`, `staff_user_id`, staff display name, `template_snapshot`, `rendered_content`, `rendering_status`, `provider_accepted_at`, `campaign_recipient_id`, `follow_up_id`, `engagement_decision_id`, `reply_reference_provider_id`, `reply_to_message_id`, `inferred_campaign_recipient_id`, `attribution_method`, and `attribution_evidence`, along with existing status and lifecycle times. Legacy template rows return null content and `rendering_status: "unavailable"`. The routes retain the same staff authorization and pagination.

## Phase 10E.2 recipient response

Admin-only `GET /api/v1/campaigns/:id/recipients?page=1&pageSize=25` returns `{ items, total }`. Each recipient has `id`, `customer_id`, `status`, `outcome_code`, `created_at`, `updated_at`, and `message: { id, status, provider_message_id } | null`. `message` is the latest linked message by creation time; this is an explicit scalar contract rather than an embedded PostgREST relationship. A draft without a snapshot returns `items: []`, `total: 0`. Query failures remain errors. Pagination follows the campaign list bounds.
# Staff lookup

`GET /api/v1/staff?page=1&pageSize=25&search=...` requires an active admin or agent profile. It returns `{items,total,page,pageSize}`. Each active staff item contains only `user_id`, `display_name`, and `role`. Search matches display names; page size is limited to 100. Assignment mutations retain their existing role and database checks.


Phase 10E.3B CRM reads: `GET /leads` and `GET /follow-ups` include nullable `customer_name` and `assigned_name` display fields. `GET /leads/:id` includes the same names. `GET /leads/:id/evidence` returns bounded `activities`, customer-scoped source `messages` and `decisions` referenced by the lead or its activity. `GET /follow-ups/:id/execution` returns bounded persisted `jobs` and outbound `messages` linked to the task; empty arrays mean that evidence is unavailable, not that delivery succeeded. These reads require active staff authentication.

## Phase 10E.3C frontend workflow notes

Existing campaign recipient, recurring occurrence, operations, policy, and knowledge endpoint contracts are unchanged. Campaign recipient outcomes and recurring execution timestamps are presented from existing fields. No migration is required.
