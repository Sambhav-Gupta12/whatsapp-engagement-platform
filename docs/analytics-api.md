# Phase 8 analytics API

All routes are `GET /api/v1/analytics/...`, require a bearer token for an **admin** staff profile, and return `Cache-Control: no-store`. A process-local limit allows 30 analytics requests per admin actor per minute. The server calls the service-role-only `analytics_report` PostgreSQL function. Aggregates contain no customer names, phone numbers, message bodies, notes, or raw errors.

| Route | Payload |
| --- | --- |
| `/overview` | `filters`, `outreach`, `engagement`, `crm`, `automation`, `followUps` |
| `/daily-outreach` | `filters`, `outreach`, `dailyTarget`, `remainingCapacity`, `targetAchievementRate`, `note` |
| `/campaigns` | `filters`, `items`, `total`, `page`, `pageSize`, `observation` |
| `/campaigns/:id` | `filters`, `campaign`, `observation` |
| `/leads` | `filters`, `crm` |
| `/automation` | `filters`, `automation` |
| `/follow-ups` | `filters`, `followUps` |
| `/trends` | `filters`, `buckets` |

Example: `GET /api/v1/analytics/overview?start=2026-12-01&end=2026-12-08&timezone=Asia%2FKolkata&scope=mock`.

Example response (empty period, values shown are actual contract fields):

```json
{
  "filters": {"start":"2026-12-01T00:00:00+05:30","end":"2026-12-08T00:00:00+05:30","timezone":"Asia/Kolkata","scope":"mock","campaignId":null,"recurringCampaignId":null,"segmentId":null,"grouping":"day"},
  "outreach": {"uniqueTargetedCustomers":0,"recipientRecords":0,"eligibleRecipients":null,"activeRecipients":0,"skippedRecipients":0,"deferredRecipients":0,"reservedMessages":0,"acceptedMessages":0,"acceptedCampaignMessages":0,"deliveredMessages":0,"readMessages":0,"failedMessages":0,"uncertainMessages":0,"recurringOccurrences":0},
  "engagement": {"inboundMessages":0,"uniqueRespondingCustomers":0,"campaignAttributedRespondingCustomers":0,"explicitResponses":0,"inferredResponses":0,"campaignResponseRate":null},
  "crm": {"newLeads":0,"automaticallyCreatedLeads":0,"qualifiedTransitions":0,"convertedTransitions":0,"lostTransitions":0,"currentActiveLeads":0,"currentStatusDistribution":{},"purchaseIntentDistribution":{},"cohortCreated":0,"cohortConverted":0,"cohortConversionRate":null,"campaignAttributedLeads":0,"lostReasons":{}},
  "automation": {"eligibleInboundEnquiries":0,"processedInboundEnquiries":0,"decisionActions":{},"decisionStatuses":{},"autonomousReservations":0,"acceptedAutonomousReplies":0,"failedAutonomousReplies":0,"uncertainAutonomousReplies":0,"suppressedAutonomousReplies":0,"humanReplies":0,"handoffs":0,"clarifications":0,"aiFailures":0,"autonomousLatencySampleCount":0,"autonomousAverageLatencySeconds":null,"humanAverageLatencySeconds":null,"handlingRate":null},
  "followUps": {"created":0,"scheduledCurrent":0,"completed":0,"cancelled":0,"overdueCurrent":0,"createdCohortCompleted":0,"automatedReservations":0,"automatedDispatchAttempts":null,"createdJobAttemptsCurrent":0,"acceptedMessages":0,"failedMessages":0,"uncertainMessages":0,"createdCohortCompletionRate":null}
}
```

## Filters

`start` and `end` accept `YYYY-MM-DD` or RFC 3339 timestamps with an explicit offset. Date-only values mean midnight in `timezone`; start is inclusive and end exclusive. Default is the most recent seven reporting-calendar days, including today. Default timezone is `Asia/Kolkata`; valid IANA zones are accepted. Maximum duration is 90 days. `scope=mock|live` defaults to `mock`. `campaignId`, `recurringCampaignId`, and `segmentId` are optional UUID filters. `grouping=day|week` defaults to day. Campaign list accepts `page=1..10000`, `pageSize=1..100`, and `sort=scheduled_desc|accepted_desc|response_rate_desc`. Bad input returns HTTP 400, missing campaign 404, missing authentication 401, agent role 403, and database failures 503 in the standard error envelope.

`filters` echoes effective UTC-offset boundaries, timezone, scope, grouping, and IDs. Outbound rows must have an explicit matching `send_mode`. Historical outbound rows with null mode are excluded from both scopes. Inbound, lead, recipient, and follow-up scope uses the customer's current `is_test` flag because those records have no immutable mode field; historical test-flag changes cannot be recovered. Mock accepted messages mean simulated provider acceptance, never actual WhatsApp delivery. Delivery/read evidence may still be present in synthetic fixtures. The API does not merge mock and live counts.

## Metric definitions

| Metric | Numerator and time | Denominator / deduplication |
| --- | --- | --- |
| Targeted customers | Distinct `campaign_recipients.customer_id` by recipient `created_at` | No denominator; `recipientRecords` counts rows, including repeat targets in other campaigns |
| Reserved outbound | `messages` outbound by `created_at` | One row per reservation; includes uncertain, failed, and unsent |
| Accepted outbound | Outbound with nonnull `provider_accepted_at`, filtered on that timestamp | One message; a reserved or uncertain row is not accepted |
| Delivered / read | Outbound with nonnull `delivered_at` / `read_at`, filtered on that event time | One message; status text alone is insufficient; out-of-order evidence is retained |
| Failed / uncertain | `submission_outcome` rejected / uncertain by `outcome_recorded_at` | One message; uncertain does not count as success |
| Responding customers | Distinct inbound `customer_id`, by `provider_occurred_at` | Multiple replies from one customer count once per period or trend bucket |
| Explicit / inferred | Inbound `attribution_method` `explicit_reply` / `recent_submitted` by provider occurrence | Message counts; inferred attribution is temporal and not proof of cause |
| Campaign response rate | Distinct customers with attributed inbound linked to recipient cohort created in range, observed lifetime-to-date | Distinct targeted customers in that cohort; null for zero |
| Campaign delivery/read rates | Campaign recipient messages with timestamp evidence, lifetime-to-date | Provider-accepted campaign messages; null for zero |
| Campaign conversion rate | Staff-confirmed converted leads linked to campaign recipient, lifetime-to-date | Attributed campaign leads; null for zero. This is a lead rate, not a recipient purchase rate |
| Lead conversion rate | Created-in-period leads currently `converted` | Created-in-period leads; a current outcome for a defined creation cohort, null for zero |
| Lead transitions | `lead_activities.status_change` `details.to` at `occurred_at` | Activity events, not inferred from current status |
| Automation handling rate | Distinct source inbound messages with an `engagement_decision` | All stored inbound messages in period, by provider occurrence; null for zero. This measures processing, not successful reply |
| Autonomous reply | `sender_origin=autonomous_engagement` message reservation or provider acceptance | AI drafts without a linked outbound message are excluded |
| Autonomous response latency | Accepted autonomous message time minus linked source inbound `provider_occurred_at`; only nonnegative durations | Average seconds and sample count; human latency unavailable without reliable source linkage |
| Follow-up completion rate | Created-in-period follow-ups currently `completed` | Created-in-period follow-ups; null for zero |
| Overdue follow-ups | Current `scheduled` rows with `due_at < now()` | Current snapshot, excludes cancelled and completed |
| Daily target achievement | Recipient rows in selected recurring campaign in range | Configured `max_recipients` times number of reporting calendar dates; null without selected recurring configuration. This is an audience-planning ratio, not a sending permission |

`scheduledCurrent`, `overdueCurrent`, `currentActiveLeads`, and status/intent distributions are **current snapshots**. Other named counts are period events except explicitly documented creation-cohort outcomes and campaign lifetime-to-date outcomes. Campaign `eligible` and overview `eligibleRecipients` are null: historical eligibility cannot be reconstructed after policy changes. `activeRecipients` counts current pending, queued, or submitted rows. Remaining policy capacity is null because it depends on current cross-path caps and cooldowns. Legacy template content is not reconstructed. Payment claims do not create conversions; staff status transitions do.

`suppressedAutonomousReplies` counts cancelled autonomous reply jobs by `finished_at`. `aiFailures` counts failed inbound engagement jobs by `finished_at`, a job failure measure rather than a Gemini-only error count. Follow-up `automatedDispatchAttempts` is null because individual attempt times are not stored; `createdJobAttemptsCurrent` sums current attempts for follow-up jobs created in the period. Cancellation reason breakdown is unavailable because the CRM follow-up record does not persist a dedicated cancellation reason.

Campaign list rows include identity, status, schedule, segment/template/recurring IDs, recipient states, submission evidence, suppression reason map, attribution counts, linked leads, conversions, and rates. The list is paginated; detail returns one row. `observation=lifetime_to_date` means outcomes after campaign creation can be included. Use the campaign creation date filter to select campaign cohorts. Suppression breakdown uses recipient `outcome_code`, and no raw customer data is returned.

Trend buckets are chronological, zero-filled for applicable count fields, and use local day or ISO-style Monday week starts in the reporting timezone. `uniqueRespondingCustomers` is unique within each bucket and cannot be summed to obtain a whole-period unique count. The trend payload includes targeted customers, accepted campaign sends, campaign delivery/read evidence, inbound volume and unique responders, new and converted leads, accepted autonomous replies, handoffs, and completed follow-ups. Under a campaign, recurrence, or segment filter, autonomous replies, handoffs, and completed follow-ups return null in trends because those events lack reliable campaign attribution. The existing admin `/api/v1/admin/operations` supplies queue and recurrence health; analytics does not duplicate it.

## Frontend mapping and limits

Use overview metric cards, daily outreach target cards, campaigns table and funnel, lead status/intent charts, automation decision charts, follow-up cards, and trends line/bar charts. For operational health, call `/api/v1/admin/operations?limit=50`. Render null rates and capacities as unavailable. Label mock data as simulated. No historical acceptance timestamp, content snapshot, missing attribution, token cost, human latency, historical eligibility, or confirmed provider delivery is invented. Embedded PostgreSQL and mocked tests do not establish hosted-database behavior or live provider performance.

## Phase 10E.2 frontend reporting

The frontend selects evidence scope from `GET /api/v1/config/messaging`: `mock_demo` defaults to `mock`, and both live modes default to `live`. A deliberate scope choice is retained in session storage for navigation. Each query sends one explicit scope. Campaign detail offers 7, 30, or 90 UTC calendar days ending at tomorrow midnight (exclusive) for recent campaigns. For an older campaign, the selected period starts on its creation date. The report selects the campaign creation cohort and observes its outcomes through now, including later delivery, read, and response evidence. Current eligibility preview remains a separate point-in-time result.
