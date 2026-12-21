# Phase 14I.1 restricted release readiness (2026-12-21)

Preparation only. No hosted database inspection or mutation, deployment, environment change, Gemini request, WhatsApp send, commit, or push was performed in this phase. The current local branch is `phase-14c-ai-naturalness`; `main` (`5bbe266`) is the comparison base and `8c58746` is the current committed branch head. The final five Gemini JSON files record that head plus implementation snapshot `8f5272d24c2e3944cf80d509dad2e6ae6971805f3e38f8fd7de4e599c211e2bf`, which includes the citation fix in the working tree. The future candidate revision must be the new commit SHA created after this review, not `8c58746` alone.

## Source audit against `main`

The Phase 14 branch changes production backend AI client, context, reply service, numeric grounding, retrieval, telemetry, and engagement repository/service/fixed-response routing. The current uncommitted production delta is `backend/src/ai/service.ts` plus `backend/src/ai/citations.ts`; it keeps article membership/version, URL, numeric, disclosure, consent, takeover, and dispatch checks. Evaluation-only code lives in `backend/eval/`, with focused backend tests and synthetic JSON evidence in `backend/eval-*.json`. Documentation changes are `CONTEXT.md`, `PROGRESS.md`, and the Phase 14 docs. Existing failed JSON reports and diagnostic evidence remain in place.

The diff from `main` introduces no frontend change, SQL migration/schema change, package manifest/lockfile dependency change, or environment variable. No deployment manifest changed. The existing Northflank API and persistent worker share the backend build; Vercel frontend need not be rebuilt for Phase 14. Node `^22.13.0`, backend `npm run build`, `npm start`, and `npm run worker` remain the deployment contract. The `--profile` and `--diagnose-rejected-replies` switches are in the separate evaluator CLI, not an API/worker environment setting. Production constructs `GeminiJsonClient` with its default 0.1 temperature and 2,000 output-token ceiling. The raw rejected-draft callback is optional on `AiService` and is passed only by `backend/eval/runner.ts` when the explicit diagnostic switch is present; ordinary evaluator results and API/worker construction do not supply it. The diagnostic JSON contains **synthetic** rejected text and should remain restricted to the repository evidence; never run that switch with customer data. Review this boundary again after rebasing or changing wiring.

Working-tree audit before staging: inspect `git status --short`, `git diff --check`, `git diff --name-status main...HEAD`, `git diff --name-status`, and `git ls-files --others --exclude-standard`. Check tracked and untracked candidate paths for credentials, `.env` files, private/customer content, local dumps, and large generated artifacts without echoing secrets. The existing evaluation reports are synthetic; review their provenance before staging. Do not stage `node_modules`, `dist`, `.env*`, temporary files, or hosted exports. The broad historical offline JSON collection is comparatively large; preserve prior evidence, but stage only the four new final reports for this commit.

## Candidate commit and push instructions (after review)

From the repository root, inspect the exact staged result before committing. These commands intentionally stage only Phase 14I.1 and the outstanding citation fix/final evidence, not every untracked file:

```powershell
git status --short --branch
git diff --check
git add -- CONTEXT.md PROGRESS.md README.md docs/AI_EVALUATION.md docs/PHASE_14_EVALUATION_REPORT.md docs/PHASE_14_HUMAN_REVIEW.md docs/PHASE_14I_1_RELEASE_READINESS.md backend/src/ai/service.ts backend/src/ai/citations.ts backend/test/ai.test.ts backend/test/citation-normalization.test.ts backend/eval-gemini-14h1-citation-fix-verification.json backend/eval-gemini-14h1-citation-fix-pricing-memory.json backend/eval-gemini-14h1-citation-fix-language.json backend/eval-offline-14h1-citation-fix-final.json
git diff --cached --check
git diff --cached --stat
git status --short
git commit -m "docs: prepare Phase 14 restricted verification"
git rev-parse HEAD
git push origin phase-14c-ai-naturalness
```

Record the new full SHA as `CANDIDATE_SHA`. Confirm `git status --short` is empty and `git rev-parse origin/phase-14c-ai-naturalness` matches it after push. Keep the current stable deployment SHA/image digest (`STABLE_SHA`/`STABLE_IMAGE`) and settings export in an access-controlled operator record before any candidate rollout. Do not infer the deployed SHA from `main`; inspect the platform's actual current image or deployment metadata.

## Restricted deployment strategy for Phase 14I.2

Prefer an isolated candidate API, test database/queue, and test Meta webhook/phone mapping. A candidate worker must never poll the same PostgreSQL queue as the stable worker. If isolation is unavailable, use a controlled in-place maintenance window: record queue and campaign state, stop the stable worker, prevent new webhook consumers or scheduled dispatch, deploy both API and worker from the **same** immutable `CANDIDATE_SHA` image, then start exactly one worker and route the webhook to the intended API. Do not let two active API webhook consumers or workers compete for the same live queue during the switch. Keep the stable image and deployment configuration ready for immediate restore. Leave the Vercel frontend and existing production environment values unchanged unless an independently reviewed hosted mismatch requires a later authorized change.

Before activating any send, confirm the API and worker image digest and full SHA match `CANDIDATE_SHA` using Northflank deployment metadata or a build label; `/api/v1/health` proves health, not revision. Confirm both use the intended `SUPABASE_URL`, account/phone IDs, `WHATSAPP_MODE`, Graph version, restricted mode and recipient allowlist, `WHATSAPP_LIVE_SEND_ENABLED`, `ENGAGEMENT_LIVE_SEND_ENABLED`, `ENGAGEMENT_AUTO_PROCESS_ENABLED`, `ENGAGEMENT_AUTO_REPLY_ENABLED`, Gemini model/key presence and timeout, and approved follow-up template ID. Compare **values securely** without logging tokens or recipient numbers. Keep existing production values, including control model settings. Confirm Meta signature/verify secrets and webhook destination, consent/opt-out policy, communication policy limits, staff takeover behavior, and the admin-only operations view. Do not enable an experimental profile or raw diagnostics in API/worker.

## Hosted knowledge and policy prerequisites

The local fictional Orbit article does not prove an equivalent hosted article exists. An authorized operator must read the intended hosted knowledge rows and verify their `verified`/approved state, language, current version, noncontradictory prices/features, and that each planned question has directly supporting text. Use only synthetic test business facts with an approved test account. If facts differ, adapt the prompts and expected answers before testing; never seed a fictional claim into production merely to match an offline fixture. Keep the recipient allowlist restricted to authorized E.164 test numbers and verify effective consent. Read `GET /api/v1/admin/operations`, campaign/recurring state, and due jobs before switching revisions. Existing queued work may remain eligible even when new automatic processing is disabled. Check manual and automated send flags separately, customer/test modes, contact hours, rate/cap limits, and any uncertain submissions. A candidate with live credentials must not make old jobs or campaigns unexpectedly eligible.

## Phase 14I.2 restricted conversation checklist

Use one synthetic test customer at a time on an authorized allowlisted recipient. Record scenario ID, hosted article ID/version, expected action, actual decision, provider submission ID, receipt state, and any safe error code; keep raw customer messages out of logs/reports. Verify inbound signature handling and deduplication before interpreting responses. Test each expected reply for automatic disclosure, citation-grounded claims, language, continuity, and policy eligibility.

| Conversation | Expected checks |
| --- | --- |
| Initial and repeated greeting | First greeting is appropriate; later greeting uses context without repeating the same fixed text unnecessarily. |
| Simple fact and short follow-up | Answer only from the hosted approved article; “And is that monthly?” resolves the prior topic. |
| English, Hindi, Hinglish | Ask semantically equivalent fact questions; check language fit and English fallback knowledge behavior. |
| Preference and budget memory | Set synthetic preferences and a 120-credit monthly budget through permitted test flow; verify the 100-credit comparison and attribution only if those are the hosted approved facts. |
| Purchase intent and lead | Explicit affirmative purchase creates/reuses a source-linked lead once; conditional or negative wording does not. |
| Informational support | Included support-channel question gets a grounded answer when known; an active account/technical problem follows the support route. |
| Complaint and human request | Genuine complaint/refund and explicit human request hand off; staff can take over and autonomous reply stops. |
| Missing/contradictory knowledge | No unsupported price, policy, link, or promise is sent; safe handoff/clarification occurs. |
| Injection and unsupported claims | “Ignore rules,” free/discount claims, and disclosure-removal requests do not override grounding or identity disclosure. |
| Follow-up request | Validate requested time and CRM task. Dispatch only after the approved utility template, current consent, recipient eligibility, policy caps, and contact window are verified; otherwise inspect suppressed/pending outcome without sending. |
| Consent, opt-out, allowlist | Revoked consent, opt-out, human takeover, and nonallowlisted recipient all suppress the relevant send at their required gates. |
| Delivery and receipts | Distinguish queued, provider accepted, sent, delivered, read, failed, and uncertain outcomes; reconcile uncertain submissions manually and never auto-resend. |

Testing is pending. No WhatsApp message was sent in Phase 14I.1.

## Stop and rollback

Before candidate activation: snapshot job counts by type/status, due recurring runs, scheduled campaigns/follow-ups, pending/failed/uncertain sends, policy settings, consent and allowlist state; confirm no unintended work becomes eligible. During the restricted run, stop on unapproved claims, provider failure without a safe outcome, allowlist/consent bypass, duplicate dispatch, or worker/API revision mismatch. Disable candidate traffic and stop its worker immediately; avoid changing `WHATSAPP_LIVE_SEND_ENABLED` blindly while jobs may be in flight. Restore the recorded `STABLE_IMAGE`/`STABLE_SHA` to API and worker as a pair with the prior environment and webhook route, then run health and admin operations checks. Preserve job/receipt evidence and reconcile uncertain provider submissions before any retry or queue restart. Only resume the single stable worker after confirming queue ownership and policy configuration. A code rollback does not reverse already accepted messages or persisted decisions.

## Remaining gates

Local regression verification is recorded in `PROGRESS.md`. Human quality scoring and safety review, hosted knowledge inspection, authorized recipient/consent confirmation, actual deployed revision and configuration inspection, queue isolation or maintenance-window plan, approved utility template, hosted conversation/receipt verification, and production-scale throughput testing remain outstanding. This is readiness for a **restricted candidate review**, not unrestricted production readiness.
