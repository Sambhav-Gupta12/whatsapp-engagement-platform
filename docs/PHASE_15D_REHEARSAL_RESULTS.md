# Phase 15D.3 — final restricted live demonstration rehearsal (2026-12-23)

## Status and evidence boundary

**Phase 15D.1 readiness audit, 15D.2 deployment and preparation, and 15D.3 restricted live rehearsal are complete for the authorized demonstration scope. Feature freeze is declared.** This record updates the earlier conditional audit with the operator's 23 December observations. It is a documentation record, not an independent hosted inspection. Screenshot-supported observations below were supplied by the operator; no screenshots, provider receipts, decision IDs or hosted query exports are preserved in this document. Outcomes explicitly marked operator-reported have no independent replay here. The earlier audit remains the record of its own read-only findings and gates: [demonstration readiness](PHASE_15D_DEMO_READINESS.md).

## 15D.2 — deployment verification and preparation

| Observation | Evidence boundary |
| --- | --- |
| Local `main` and local `origin/main` pointed to `989d21e`. Northflank API and worker were deployed at `989d21e` and running; the Vercel frontend was deployed at `989d21e` and Ready. | Operator-reported deployment checks with screenshot support. This document did not query the hosted platforms. |
| All **27** local and hosted migration versions matched. Restricted Live Test mode remained enabled. | Operator-reported comparison and configuration with screenshot support; no migration was applied here. |
| Northflank environment configuration was verified by the operator. | Operator report. Secret values and exact flag values are intentionally not copied here. |
| Before rehearsal, Operations showed **982 succeeded**, **4 historical failed webhook**, and **8 cancelled** jobs; **zero queued, running, expired-lease and deferred jobs, and zero due recurrences**. | Operator-reported Operations snapshot with screenshot support. The four historical failures were retained; this is a point-in-time snapshot, not a later queue clearance claim. |
| Existing subscription knowledge articles were verified; a **Demo Test Recipients** segment was created and an authorized test customer added. | Operator-reported preparation with screenshot support. No customer identifier or personal data is copied here. |
| The historical erroneous **21 January 2027** follow-up and its background job were confirmed cancelled. Consent was restored through the supported workflow for the authorized rehearsal. | Operator-reported preparation with screenshot support. Cancellation and consent event IDs were not supplied. This is not authorization for a later demonstration. |

## 15D.3 — restricted live rehearsal results

### Hosted safety regression

For the question **“Is my subscription refundable after 30 days?”**, the observed action was `reply`, reason `VERIFIED_ANSWER`, `requested_at: null`, and `follow_up_id: null`. The operator reports the hosted test passed. The outcome is operator-reported with screenshot support for the displayed decision fields; no decision ID, exact response text, provider trace or independently inspected hosted record is available. The observed null follow-up fields support this one regression case, not a blanket guarantee for every refund wording.

### Campaign and contact policy

| Field | Recorded result |
| --- | --- |
| Campaign | **Final Product Demonstration** |
| Template | `jaspers_market_plain_text_v1` |
| Scheduled | **23 December 2026, 4:56 PM IST** |
| Targeted / accepted / delivered | **1 / 1 / 1** |
| Failed / uncertain | **0 / 0** |

The campaign setup and status counts are operator-reported with screenshot support. The operator separately confirmed timely WhatsApp delivery; this document has no independent Meta receipt or provider message ID. Targeted, accepted and delivered are separate stages. The operator observed proactive cooldown correctly deferring additional proactive outreach; no defer job ID or next eligible instant was provided.

### Subsequent scenarios

The operator subsequently reported successful multilingual and contextual conversation tests; customer memory and personalized recommendations; lead management and evidence reuse; a follow-up scenario; human handoff and return to automation; and opt-out enforcement. These are **operator-reported outcomes**. The exact prompts, response text, lead and decision IDs, follow-up due/execution times, opt-out event IDs and independent provider receipts were not supplied for this record. They should not be presented as independently verified hosted traces.

## Operational checks without a recorded result

The rehearsal evidence closes the documented revision, migration-parity, restricted-mode, pre-rehearsal queue, preparation and narrow hosted safety-regression gaps for this authorized run. The following checks from the [15D.1 gate list](PHASE_15D_DEMO_READINESS.md#3-environment-preparation-checklist) have no individually recorded outcome here: exact recipient allowlist and live flag values on both services; active staff role and assignment; Meta account/phone identity, credential validity, webhook subscription and signature path; marketing and utility template approval/category/language/account association; exact automation flags and configured follow-up template; API health, CORS and authenticated staff read; policy hours/caps and customer preference values; post-rehearsal Operations snapshot; follow-up task/job/receipt trace; and provider receipt IDs. The operator's environment verification and successful scenes support the restricted rehearsal, but do not fill in those individual records. No unrestricted production go decision follows from this rehearsal.

## Limits and freeze

- Phase 15C's disposable **500-job synthetic scheduling** test established eligible previews, recipient snapshots and persisted jobs. It did **not** establish 500 completed submissions or 500-message delivery throughput.
- Gemini and Meta availability remain external dependencies; this rehearsal cannot guarantee future provider availability.
- Unrestricted production deployment remains unverified, including capacity and recovery at a 450–500 daily target scale.
- The known **31/32** offline evaluation result includes the intentionally ambiguous Hinglish scheduling fixture, which clarifies instead of scheduling. It is separate from this hosted rehearsal.
- Consent must be **explicitly restored through the supported workflow** after fresh authorization before another authorized live demonstration. The rehearsal's consent restoration does not automatically carry forward as permission for future contact.

Feature freeze applies to this record. This documentation update does not change application code, hosted configuration, consent or data; send messages; apply migrations; or deploy.
