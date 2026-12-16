# WhatsApp Cloud API and webhooks

## Phase 7.5F dispatch outcomes

All outbound paths record provider acceptance, evidenced rejection, or uncertainty. A timeout, 429, 5xx, malformed success body, or unexplained exception is uncertain. Reservations are idempotent and uncertain messages are never automatically sent again. The worker marks reservations still queued after two minutes uncertain; an already in-flight provider request cannot be recalled after a policy change. A late valid provider status reconciles only a known provider message ID. Admins can list `GET /api/v1/whatsapp/outcomes/uncertain` and record externally verified acceptance or rejection through `POST /api/v1/whatsapp/outcomes/:id/reconcile` with `{resolution, providerMessageId?, evidence}`. Resolution is audited and never sends. Migration: `20261216000600_dispatch_outcomes.sql`.

Phase 3 adds an isolated Graph API client, a mock client, signed webhook intake, durable event jobs, and a separate worker. The backend defaults to `WHATSAPP_MODE=mock`. This phase's verification used fictional customers and mocked HTTP responses. No request was sent to Meta.

Phase 7.5B optionally creates a durable `engagement_process` job in the same webhook completion transaction as a newly persisted inbound message. Enable new job creation with `ENGAGEMENT_AUTO_PROCESS_ENABLED=true` on the worker after applying its migration and configuring Gemini. Existing queued jobs remain eligible if the flag is later disabled. The worker only creates engagement decisions and drafts; it does not send generated replies. See [engagement](engagement.md) for lease, retry, and supersession behaviour.

Phase 7.5C adds an account-aware direct-send reservation and a database [communication policy](communication-policy.md). Direct text still needs a recent inbound within the WhatsApp service window. Approved marketing templates follow proactive contact hours and frequency limits; support replies retain their reactive policy. Known policy reasons appear in `error.details` while the existing HTTP error codes remain stable.

## Meta configuration

Create a Meta developer app and WhatsApp Business Account with a business phone number. Configure a public HTTPS callback at `GET/POST https://<host>/api/v1/webhooks/whatsapp`, enter a private verification token, and subscribe the WhatsApp `messages` field. The GET handshake checks `hub.mode` and `hub.verify_token`, then echoes `hub.challenge`. POST deliveries require `X-Hub-Signature-256` and are checked against the original request body using the app secret. Meta documents these verification and signature headers. [Meta webhook setup](https://developers.facebook.com/docs/graph-api/webhooks/getting-started/)

Set the following in `backend/.env`.

| Variable | Purpose |
| --- | --- |
| `WHATSAPP_MODE` | `mock` by default; `live` selects the official Graph API client |
| `WHATSAPP_GRAPH_VERSION` | Versioned Graph API path, default `v27.0` |
| `WHATSAPP_PHONE_NUMBER_ID` | Sending phone number ID |
| `WHATSAPP_BUSINESS_ACCOUNT_ID` | Account ID for template retrieval |
| `WHATSAPP_ACCESS_TOKEN` | Server-side Meta access token for the live client |
| `META_WEBHOOK_VERIFY_TOKEN` | Callback handshake token |
| `META_APP_SECRET` | App secret for webhook HMAC verification |
| `WHATSAPP_LIVE_SEND_ENABLED` | Explicit `true` required with live mode |
| `SUPABASE_URL`, `SUPABASE_SECRET_KEY` | Server-side persistence and worker access |

The secret key and Meta token belong on the backend only. The mock client returns generated `mock-...` IDs and empty template retrieval results. For local mock sends, configure a fictional phone number ID and use test customers with an explicit consent grant. Live mode requires all Meta fields and the explicit enable flag at startup. The SQL policy rejects test customers in live mode and regular customers in mock mode.

The client calls `POST /<phone-number-id>/messages` for text and template sends, and `GET /<business-account-id>/message_templates` for template retrieval. It follows template pages and uses the configured Graph version. [Meta WhatsApp overview](https://developers.facebook.com/documentation/business-messaging/whatsapp/overview), [Meta template reference](https://developers.facebook.com/docs/graph-api/reference/whats-app-business-account/message_templates/)

## API

All staff routes require a Supabase bearer token. `GET /api/v1/whatsapp/templates` is admin only. It retrieves and synchronizes template approval states into the database, returning `{ "templates": [...] }`. Templates must have an approved local state before a send can be reserved.

`POST /api/v1/whatsapp/messages` accepts an `Idempotency-Key` header with 8–128 letters, digits, underscores, or hyphens. Admins and agents can send a text message or an approved template. The request body uses a customer UUID. Examples:

```http
POST /api/v1/whatsapp/messages
Authorization: Bearer <staff-access-token>
Idempotency-Key: fictional-text-001
Content-Type: application/json

{"type":"text","customerId":"10000000-0000-4000-8000-000000000001","body":"Automated assistance: Hello"}
```

```http
POST /api/v1/whatsapp/messages
Authorization: Bearer <staff-access-token>
Idempotency-Key: fictional-template-001
Content-Type: application/json

{"type":"template","customerId":"10000000-0000-4000-8000-000000000001","templateId":"20000000-0000-4000-8000-000000000001","components":[]}
```

A newly accepted mock send returns HTTP 201 with `{"messageId":"<uuid>","mode":"mock"}`. Reusing a key with the same request returns HTTP 200 with `{"messageId":"<uuid>","duplicate":true}`. Reusing it with changed send details returns HTTP 409. A policy conflict also returns HTTP 409. Meta API errors return HTTP 502 without exposing the provider body.

Before reserving a send, PostgreSQL checks customer status, mode eligibility, the latest effective WhatsApp consent event, template approval, and the inbound 24-hour window for free-form text. A database trigger also rejects a marketing-template reservation when an active marketing opt-out or hold exists. These checks apply to direct sends; manual text replies retain the existing global consent and service-window requirements. The reservation and message record use one transaction. A unique send key prevents another API request from creating a second send. Direct-send ambiguous provider outcomes still need the separate Phase 7.5 reliability fix described in the backend completion audit; an operator should reconcile them before considering another send. A separate authorization and recipient review is required before enabling real messaging.

## Webhook processing

The POST callback verifies the signature before JSON parsing. It normalizes inbound messages and sent, delivered, read, and failed status changes. One database transaction inserts each unique event and its job. The endpoint returns HTTP 200 after that transaction commits. A database failure returns an error so the delivery can be retried. Meta calls for an HTTP 200 response and may deliver batches. [Meta webhook setup](https://developers.facebook.com/docs/graph-api/webhooks/getting-started/)

Run `npm run worker` from `backend/` with Supabase configured. The worker claims jobs with a lease, persists inbound customers and messages, applies outbound status changes, and retries failed jobs with bounded backoff. Incoming unknown numbers create customer records without consent. The signed inbound event carries a conservative deterministic communication classification. A database trigger persists a global revocation or a marketing restriction in the **same transaction** as the inbound message, with a customer-scoped source-message reference. Existing exact `STOP`, `UNSUBSCRIBE`, and `OPT OUT` processing remains idempotent. A global revocation cancels queued automated follow-ups through the existing consent trigger; campaign and follow-up reservations recheck current consent. Campaign preview and dispatch also recheck active marketing restrictions. Unique provider IDs and event keys deduplicate retries. Status updates never regress a message from read to delivered or sent. A status that arrives before its outbound send record is linked retries until the link appears or the job exhausts its attempts.

### Supported restriction language and limits

The classifier normalizes Unicode (NFKC), case, repeated whitespace, and common punctuation. It recognizes exact `STOP`, `UNSUBSCRIBE`, `OPT OUT`; direct English requests such as “Please stop messaging me,” “Do not contact me again,” and “Don't send me any more messages”; Hinglish “Mujhe message mat bhejo” and “Mujhe dobara contact mat karna”; and Hindi “मुझे मैसेज मत भेजिए” and “मुझे दोबारा संपर्क मत करना.” Marketing-only examples include “Stop sending promotional offers,” “I don't want marketing messages,” “Mujhe promotional messages mat bhejo,” and “मुझे प्रचार वाले संदेश मत भेजिए.” “Too many messages,” “Please stop sending updates,” and requests to reduce promotions create a marketing hold for staff review. The matcher rejects reported or quoted commands, questions such as “How can I unsubscribe?”, negated commands such as “Don't stop sending me updates,” product rejection, and subscription cancellation.

This is a deliberately narrow phrase set, not comprehensive natural-language understanding. Unrecognized or complex wording may require staff review and a manual consent action. The classifier does not accept an API-supplied template category or AI verdict as authorization. Marketing restriction rows never clear on ordinary interest; an admin must resolve one explicitly. Current global consent still applies to utility/text sends. The wider cooldown, timezone, contact-hour and frequency policy is outside Phase 7.5A.

The [Phase 3 migration](../supabase/migrations/20261213000300_whatsapp_webhooks.sql) contains the transactional queue, worker, reservation, and status functions. [Phase 3 SQL assertions](../supabase/tests/phase3.sql) cover consent, the service window, deduplication, inbound persistence, opt-out blocking, and out-of-order statuses. Apply migrations and run assertions against a disposable local database before connecting Meta.

Phase 7.5A adds [a forward migration](../supabase/migrations/20261216000100_durable_communication_restrictions.sql) for durable source-linked restrictions, admin-only resolution, and database marketing gates. Run `npm run test:phase7-5a` from the repository root against disposable embedded PostgreSQL.
# Phase 7.5E snapshots and lifecycle

Outbound reservations now create a row in `message_snapshots` in the same database transaction. Text snapshots retain the exact reserved body. Template snapshots retain internal and provider template IDs, name, language, category, component definitions, the provider request's recipient-specific components, rendered content, rendering status, and creation time. A database trigger rejects updates and deletes of snapshots. Template synchronization can change current definitions without changing a prior snapshot. A reservation is evidence of intent to submit, not of provider acceptance or delivery.

Rendering replaces numbered and named text placeholders in BODY, textual HEADER, and FOOTER components, including repeated placeholders and Unicode. Static button labels are retained as structured content. Components that cannot be represented faithfully retain their definitions and parameters and are marked `partial`; an empty or invalid definition is `unavailable`. Rendered text is plain data and must be escaped by clients. Historical template messages have no reconstructed snapshot and are returned with `rendering_status: "unavailable"`.

`created_at` is the reservation time. `provider_accepted_at` is local time when the API returned a provider message ID. `sent_at`, `delivered_at`, and `read_at` record provider status occurrence times when received; older `sent_at` values may have been populated at API completion. `failed_at` is local failure recording time. Inbound `provider_occurred_at` is the provider's inbound time. Webhook `received_at` and `processed_at` are local receipt and processing times. Future response latency should use inbound `provider_occurred_at` and the outbound provider status time when available, with the known legacy `sent_at` caveat. An uncertain queued reservation with no provider ID is not a confirmed send.

Inbound webhook context IDs are stored as `reply_reference_provider_id`. A same-customer, same-conversation outbound match fills `reply_to_message_id`; an unresolved ID remains available for later matching when a provider ID is recorded. Explicit references override campaign inference.
# Restricted live integration testing (Phase 10C)

Set `WHATSAPP_MODE=live`, `WHATSAPP_LIVE_SEND_ENABLED=true`, and `WHATSAPP_LIVE_TEST_MODE=true` on both API and worker, with `WHATSAPP_LIVE_TEST_RECIPIENTS` set to a nonempty comma-separated list of E.164 numbers such as `+919876543210`. The existing live credentials, phone number, business account, and webhook secrets are also required. The list is validated at startup and enforced before every Graph message request. Outbound sends to other recipients receive `RECIPIENT_NOT_ALLOWLISTED`; no transport request is made. The setting is server-side only. Unrestricted live mode requires `NODE_ENV=production` as well as the explicit live send flag. Consent, policy, customer-mode, and automation enablement remain in force.

The worker checks the persisted `messages.send_mode` for each prepared campaign, recurring campaign, autonomous reply, and follow-up reservation. A missing or incompatible mode is finalized as `DISPATCH_MODE_MISMATCH` without provider execution or automatic retry. Webhook intake and delivery receipts continue to run independently of outbound automation flags. No migration is required.
