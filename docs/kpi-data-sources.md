# Phase 8 KPI source map

Phase 8 is implemented in `20261216001000_kpi_analytics.sql` and documented in [analytics-api.md](analytics-api.md). The table below remains the authoritative source map. Rates use cohort denominators and null for zero denominators. Historical eligibility and policy capacity are unavailable; mock sends are simulated.

No KPI endpoint is implemented in Phase 7.5. Use the following source records and define reporting windows before presenting figures.

| Metric | Authoritative source and interpretation |
| --- | --- |
| Targeted and submitted | `campaign_recipients` counts scheduled targets and outcomes; join `messages.campaign_recipient_id` for actual outbound reservations and `provider_accepted_at` for accepted submissions. A target is not a send. |
| Delivered and read | `messages.delivered_at` and `read_at`; preserve provider event time and non-regressing status. |
| Failed, uncertain, skipped, deferred | `messages.submission_outcome`, `outcome_reason_code`, `outcome_recorded_at`; `campaign_recipients.status/outcome_code`; `jobs.status/run_at/last_error_code`. A deferred job is not a failed send. |
| Responding customers and latency | Inbound `messages` with `reply_to_message_id` or `inferred_campaign_recipient_id`, using `provider_occurred_at` against the accepted outbound time. `attribution_method=recent_submitted` is temporal inference, not proof the campaign caused a reply. |
| Leads and lifecycle | `leads.status`, `created_at`, `converted_at`, `lost_at`, `source_message_id`, `campaign_recipient_id`, and `lead_activities` for stage changes. Staff-controlled conversion is distinct from customer-reported payment. |
| Autonomous engagement and handoffs | `engagement_decisions.action/reason_codes/autonomous_outcome` joined to `messages.engagement_decision_id` and `conversation_handoffs`. A draft without a linked outbound message is not an autonomous response. |
| Follow-ups | `follow_ups.status/due_at/finished_at` and `messages.follow_up_id`; jobs and outcome codes distinguish suppression from provider acceptance. |
| Recurring performance and queue health | `recurring_campaigns`, `recurring_run_events`, and `campaigns.recurring_campaign_id/occurrence_local_date`; `jobs` lease, attempt, status, and run timestamps. |

Historical template bodies that predate snapshots cannot be reconstructed. Unreferenced campaign responses use conservative inference. Hosted Supabase, real provider delivery, and multi-connection capacity are unverified, so Phase 8 must label those limits rather than fabricate historical certainty.
