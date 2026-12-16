# Campaigns and scheduling (Phase 4)

For frontend template selection, admin-only `GET /api/v1/whatsapp/templates/stored` lists stored templates with local UUIDs and approval/component data. Campaign and recurring mutations require those local UUIDs. `GET /api/v1/whatsapp/templates` still syncs from Meta and returns provider definitions; it is an explicit user action in the frontend.

## Phase 7.5I daily recurring campaigns

Admins can create, list, read, replace, pause, resume, disable, and inspect occurrences under `/api/v1/campaigns/recurring`. A configuration stores a daily `HH:mm` time, IANA timezone, active segment, approved marketing template, optional relevance topic, parameter map, date bounds, and `maxRecipients` (default 500, maximum 5000). Updates and state changes require `expectedVersion`. The worker atomically generates at most one campaign per configuration and local date. It allows one run within two hours of the due time; older missed runs are recorded and skipped, with the next run moved to the future. Pausing prevents generation; resuming calculates the next future local time. Disabling is terminal. The existing campaign recipient jobs still recheck policy at dispatch.

Selection is limited to current eligible members of the configured segment and available reservation capacity. It orders least recently contacted customers first with customer ID as a tie-breaker. Consent, mode, marketing restrictions, human ownership, relevance, contact hours, cooldown, frequency, and capacity are checked at selection and again at dispatch. The maximum is a ceiling, not a delivery promise. Only the configured approved template language is used; automatic language-variant selection is deferred.

`parameterMap` now also accepts `current_interest` and `current_requirement`. They resolve to short, active, positive structured-memory subjects at reservation time. Raw customer messages, budgets, and arbitrary AI text are not used. A missing required value skips that recipient with `PERSONALIZATION_UNAVAILABLE`. The resolved components and template definition remain in the immutable message snapshot. Migrations: `20261216000800_recurring_campaigns.sql` and `20261216000900_operational_visibility.sql`.

Campaign routes require an active admin bearer token. The worker uses the server-only Supabase secret key. Campaigns use approved **marketing** templates synced from Meta and a static segment. Drafts can be edited or deleted; a scheduled campaign snapshots current segment membership into recipients and durable jobs.

## API

All routes are under `/api/v1`:

| Method | Route | Purpose |
| --- | --- | --- |
| `POST` | `/campaigns` | Create draft |
| `GET` | `/campaigns` | Paginated list (`page`, `pageSize`) |
| `GET` | `/campaigns/:id` | Detail |
| `PUT` | `/campaigns/:id` | Replace draft fields |
| `DELETE` | `/campaigns/:id` | Delete draft |
| `GET` | `/campaigns/:id/preview` | Eligibility count and template preview |
| `GET` | `/campaigns/:id/dry-run` | Same read-only preview; sends nothing |
| `POST` | `/campaigns/:id/schedule` | Snapshot recipients and schedule jobs |
| `POST` | `/campaigns/:id/pause` | Stop new claims |
| `POST` | `/campaigns/:id/resume` | Resume new claims |
| `POST` | `/campaigns/:id/cancel` | Cancel unclaimed jobs |
| `GET` | `/campaigns/:id/recipients` | Paginated recipient outcomes and message statuses |

Create and update body:

```json
{
  "name": "Fictional winter offer",
  "segmentId": "20000000-0000-4000-8000-000000000001",
  "templateId": "40000000-0000-4000-8000-000000000001",
  "parameterMap": { "1": "display_name" }
}
```

`parameterMap` uses template body placeholder numbers as keys. Sources are `display_name` or `phone_e164`. Every numbered placeholder must be mapped. Templates with parameters outside the body are rejected until those component mappings are supported. Schedule with `{"scheduledAt":"2026-12-14T09:00:00+05:30"}`. The timestamp must be in the future. The scheduled template must belong to the configured WhatsApp Business Account when one is set. Preview is a point-in-time estimate; dispatch rechecks eligibility.

## Worker and policy

Run `npm run worker` from `backend` after applying migrations. Webhook jobs run first, so inbound opt-outs are processed before pending campaign sends. PostgreSQL claims due jobs with `FOR UPDATE SKIP LOCKED` and a lease token. Expired leases can be claimed again, with at most five attempts. Preparation failures use exponential backoff. A unique job key and unique message send key prevent duplicate work.

Since Phase 7.5C, the shared [communication policy](communication-policy.md) checks campaign state, customer status, consent, mock/live mode, marketing restrictions, takeover, template approval, local contact hours, cooldown, frequency, and daily capacity before reservation. Temporary restrictions move the job to its next eligible time without consuming an attempt; permanent blocks record an outcome code. Preview and dry-run remain read-only and now report `deferredNow` and `policyBlockedNow` alongside existing fields. Dispatch limits are configured in the database settings row; the older worker environment values remain accepted for compatibility but do not override the shared dispatch settings.

An outbound reservation is written before calling Meta. A timeout, connection failure, rate limit, or server error leaves the recipient `uncertain` and is never automatically resent; reconcile it against Meta status data before manual action. A clear provider rejection records `failed`. Message delivery and read states appear through the recipient list's linked message. Pausing and cancelling stop future claims; a request already in flight may finish. Mock mode only sends to test customers. Live mode requires the existing explicit enable flag and business authorization before contacting real customers.

## Verification

`npm run test:phase4` from the repository root applies all migrations to disposable embedded PostgreSQL and checks a synthetic 500-recipient campaign, scheduling, late opt-out, uncertain outcome, daily cap, retry backoff, pause, and cancellation. Backend `npm test` uses mocked WhatsApp calls for API and worker behavior. No real message is sent.
# Phase 7.5D relevance

Campaign preview and dispatch use the same exact normalized topic rule for current structured product interests. Positive current interest qualifies a matching topic; an explicit current rejection suppresses it with `NEGATIVE_INTEREST`, even if a staff-maintained interest still lists the product. Unknown, expired, withdrawn, and superseded evidence does not qualify. Staff-maintained interests remain eligible unless a current source-backed rejection overrides the matching topic. Segment-only campaigns continue without a positive-interest requirement. When no relevance topic is set, an approved template name that exactly names a rejected product also suppresses it; generic template names cannot establish a product subject. Unresolved complaints remain suppressed. Dispatch rechecks relevance before reservation, then the unified communication policy still governs consent, marketing restrictions, ownership, hours, and limits. Preview is read-only and now reports `negativeInterestNow` within the existing counts.
# Phase 7.5E response attribution

Campaign dispatch snapshots each recipient's resolved provider parameters and the template definition during reservation. `messages.campaign_recipient_id` remains the direct outbound relationship. Inbound messages with a resolvable explicit provider reply reference inherit that campaign recipient with `attribution_method=explicit_reply`. Otherwise the database considers the latest confirmed provider-accepted campaign message to the same customer and conversation within 72 hours before the inbound provider occurrence time. The window can be configured with the PostgreSQL `app.campaign_attribution_hours` setting, clamped to 1–720 hours. Failed, uncertain, unsubmitted, future, and tied latest candidates are excluded. Once a campaign recipient has an attributed inbound response, later unreferenced messages are not automatically treated as new responses to that recipient. Out-of-order unreferenced inbound messages are not retrospectively reattributed. The stored evidence includes the outbound message ID, acceptance time, and window. Inference indicates a temporal association, not campaign causality; ambiguous or insufficient evidence leaves attribution null.
