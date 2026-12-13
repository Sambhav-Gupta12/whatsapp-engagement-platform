# Campaigns and scheduling (Phase 4)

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

The database checks campaign state, customer status, effective WhatsApp consent, mock/live customer mode, current template approval, per-customer cooldown, and the daily cap in one reservation transaction immediately before the API call. The daily cap counts all outbound reservations across campaigns and manual sends within a UTC day. `CAMPAIGN_DAILY_SEND_LIMIT` defaults to 1000 and `CAMPAIGN_CUSTOMER_COOLDOWN_HOURS` defaults to 24. The limit is configuration, not a fixed 500-recipient rule. Jobs exceeding the cap move to the next UTC day without consuming an attempt.

An outbound reservation is written before calling Meta. A timeout, connection failure, rate limit, or server error leaves the recipient `uncertain` and is never automatically resent; reconcile it against Meta status data before manual action. A clear provider rejection records `failed`. Message delivery and read states appear through the recipient list's linked message. Pausing and cancelling stop future claims; a request already in flight may finish. Mock mode only sends to test customers. Live mode requires the existing explicit enable flag and business authorization before contacting real customers.

## Verification

`npm run test:phase4` from the repository root applies all migrations to disposable embedded PostgreSQL and checks a synthetic 500-recipient campaign, scheduling, late opt-out, uncertain outcome, daily cap, retry backoff, pause, and cancellation. Backend `npm test` uses mocked WhatsApp calls for API and worker behavior. No real message is sent.
