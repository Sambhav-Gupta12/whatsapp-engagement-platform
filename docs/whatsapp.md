# WhatsApp Cloud API and webhooks

Phase 3 adds an isolated Graph API client, a mock client, signed webhook intake, durable event jobs, and a separate worker. The backend defaults to `WHATSAPP_MODE=mock`. This phase's verification used fictional customers and mocked HTTP responses. No request was sent to Meta.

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

Before reserving a send, PostgreSQL checks customer status, mode eligibility, the latest effective WhatsApp consent event, template approval, and the inbound 24-hour window for free-form text. The reservation and message record use one transaction. A unique send key prevents another API request from creating a second send. A transient or ambiguous external failure is recorded without an automatic resend, because the remote send may already have succeeded. A separate authorization and recipient review is required before enabling real messaging.

## Webhook processing

The POST callback verifies the signature before JSON parsing. It normalizes inbound messages and sent, delivered, read, and failed status changes. One database transaction inserts each unique event and its job. The endpoint returns HTTP 200 after that transaction commits. A database failure returns an error so the delivery can be retried. Meta calls for an HTTP 200 response and may deliver batches. [Meta webhook setup](https://developers.facebook.com/docs/graph-api/webhooks/getting-started/)

Run `npm run worker` from `backend/` with Supabase configured. The worker claims jobs with a lease, persists inbound customers and messages, applies outbound status changes, and retries failed jobs with bounded backoff. Incoming unknown numbers create customer records without consent. A text message consisting of `STOP`, `UNSUBSCRIBE`, or `OPT OUT` records a revocation with the incoming message ID as evidence. Unique provider IDs and event keys deduplicate retries. Status updates never regress a message from read to delivered or sent. A status that arrives before its outbound send record is linked retries until the link appears or the job exhausts its attempts.

The [Phase 3 migration](../supabase/migrations/20261213000300_whatsapp_webhooks.sql) contains the transactional queue, worker, reservation, and status functions. [Phase 3 SQL assertions](../supabase/tests/phase3.sql) cover consent, the service window, deduplication, inbound persistence, opt-out blocking, and out-of-order statuses. Apply migrations and run assertions against a disposable local database before connecting Meta.
