# Customer API

All routes use `/api/v1`. Send `Authorization: Bearer <Supabase access token>`. Admins can create and edit customers, import CSV, and manage segments. Agents and admins can read customers and record opt-outs. Admins alone can record consent grants. Customer data is read through a server-only Supabase client after staff authorization.

## Customer records

- `GET /customers` lists records. Query parameters are `page` (default 1), `pageSize` (default 25, maximum 100), `search` (name or phone), `status`, `tag`, `segmentId`, `interest`, `consent` (`granted`, `revoked`, or `unknown`), `sort` (`created_at`, `updated_at`, `name`, or `phone`), and `order` (`asc` or `desc`). Filters apply before pagination. The response has `items`, `total`, `page`, and `pageSize`.
- `GET /customers/:id` returns `{ "customer": { ... } }`.
- `POST /customers` creates a customer. `PUT /customers/:id` replaces editable fields and accepts `status` as `active` or `archived`. Both return the customer. A phone can include a `defaultCountry` ISO country code for national format. Stored phones are normalized to E.164.
- `DELETE /customers/:id` archives the customer and returns HTTP 204. History and related records remain.
- `GET /customers/:id/activities?page=1&pageSize=25` returns paginated activity history.
- `GET /customers/:id/consent` returns consent events in effective time order.
- `POST /customers/:id/consent` appends a grant or revocation event. The request requires `decision`, `source`, `evidenceReference`, and an ISO `occurredAt` timestamp. `source` accepts `web_form`, `in_person`, `customer_request`, or `other`. The response has `eventId`.
- `GET /customers/:id/marketing-restrictions` lists active and resolved marketing opt-outs and holds with source message IDs and resolution details. Admins and agents may read it.
- `POST /customers/:id/marketing-restrictions/:restrictionId/resolve` is admin-only. Send `{"reason":"Customer confirmed the restriction can be cleared"}` (3–500 characters). The response contains the resolved restriction. Resolution is explicit and records the admin, time, and reason. Resolving a marketing restriction does not grant global WhatsApp consent.
- `GET /customers/:id/contact-preferences` returns `{ "contactPreferences": { "timezone": null, "days": null, "start": null, "end": null, "effectiveTimezone": "Asia/Kolkata", ... } }`. Admins and agents may read it.
- `PUT /customers/:id/contact-preferences` is admin-only. Send all four fields, for example `{ "timezone": "Asia/Kolkata", "days": [1,2,3,4,5], "start": "09:00", "end": "18:00" }`. Use `null` to inherit the business default. Days are ISO weekdays (Monday 1). Overnight windows and invalid IANA timezones are rejected. The response contains `contactPreferences`; an actor/time-stamped customer activity records the before and after values. See [communication policy](communication-policy.md).

Create a fictional customer:

```http
POST /api/v1/customers
Authorization: Bearer <access-token>
Content-Type: application/json

{
  "phone": "(202) 555-0123",
  "defaultCountry": "US",
  "displayName": "Fictional Mira",
  "preferredLanguage": "en",
  "isTest": true,
  "preferences": { "contact_time": "morning" },
  "interests": ["sample"],
  "tags": ["demo"]
}
```

The HTTP 201 response contains a customer with `phone_e164` set to `+12025550123` and `consent_status` set to `unknown`. A duplicate normalized phone returns HTTP 409.

Record an opt-out:

```http
POST /api/v1/customers/10000000-0000-4000-8000-000000000001/consent
Authorization: Bearer <access-token>
Content-Type: application/json

{
  "decision": "revoked",
  "source": "customer_request",
  "evidenceReference": "fictional-conversation-1",
  "occurredAt": "2026-01-01T10:00:00Z"
}
```

An effective opt-out appears as `consent_status: "revoked"`. The latest event with `occurred_at <= now()` determines the status. A missing grant remains `unknown` and is ineligible for proactive outreach.

Signed inbound global opt-outs append a revocation with `source_message_id` and the provider message ID as evidence. Previous grants and revocations remain. Replaying the same provider message cannot create another revocation. An ordinary later enquiry never grants consent. Effective consent is ordered by `occurred_at DESC, id DESC`; the inbound provider timestamp is used for webhook revocations, including delayed deliveries. Only the existing authorized consent-management route can record a later grant.

Marketing-only opt-outs and unclear communication requests are separate durable records. They block approved marketing-template sends and campaign dispatch but do not replace global consent or block otherwise eligible utility/text support. A marketing opt-out or hold remains active until an admin resolves it with a reason. Staff should review a hold against the source message before resolving it. Customer `preferences` JSON is not used as a client-controlled bypass for these restrictions.

## CSV import

`POST /customers/import?defaultCountry=US&isTest=true` accepts `Content-Type: text/csv` with at most 500 rows and a 200 KB request body. Required headers are `phone,display_name`. Optional headers are `preferred_language,tags,interests`. Separate tags and interests with `|`. The parser supports quoted commas and UTF-8 BOMs. The entire file is validated and duplicate normalized phones within the file are rejected before writes. Existing database phones are skipped and reported by CSV line number. Each accepted row is saved atomically with its tags, preferences, and activity. A later row may fail after earlier rows succeeded, so the response is a summary of the completed import.

```http
POST /api/v1/customers/import?defaultCountry=US&isTest=true
Authorization: Bearer <access-token>
Content-Type: text/csv

phone,display_name,preferred_language,tags,interests
2025550123,Fictional Mira,en,demo|prospect,sample
2025550124,Fictional Jay,hinglish,demo,pricing
```

A successful response looks like `{"created":1,"duplicates":[3]}`. The import never creates consent events. Explicit evidence is required through the consent endpoint.

## Tags and segments

- `GET /tags` returns tag IDs and names. Customer create and replace operations accept `tags` and create missing names.
- `GET /segments` returns segment definitions.
- `POST /segments` creates a segment from `{"name":"Prospects","description":"Fictional demo","status":"active"}`.
- `PUT /segments/:id` replaces those fields.
- `PUT /customers/:id/segments` replaces the customer's static segment membership from `{"segmentIds":["30000000-0000-4000-8000-000000000001"]}`.

Invalid requests return HTTP 400 with `VALIDATION_ERROR` or a specific error code. Missing records return HTTP 404. Duplicates return HTTP 409. Missing and invalid credentials return HTTP 401; insufficient staff role returns HTTP 403. A database dependency failure returns HTTP 503. Errors include a request ID and exclude personal data.

The [Phase 2 migration](../supabase/migrations/20261213000200_customer_management.sql) adds preference, interest, and activity storage plus transactional customer and consent functions. Run [phase2.sql](../supabase/tests/phase2.sql) against a disposable local database after the migrations. The functions are executable only by `service_role`; the backend checks staff authorization before invoking them. The service key belongs only in `backend/.env` as `SUPABASE_SECRET_KEY`.
