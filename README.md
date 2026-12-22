# Engage

**AI-powered WhatsApp Customer Engagement and Lead Management System**

Engage is an internship evaluation project for consent-aware outreach, inbound conversations, grounded AI assistance, leads, follow-ups, and operational reporting in one staff workspace. **[Live demonstration](https://engage-crm-vert.vercel.app/)** (staff sign-in required; restricted live messaging).


## Screenshots

### Dashboard

![Engage dashboard](docs/screenshots/01-dashboard.png)

### Inbox

![Engage inbox](docs/screenshots/02-inbox.png)

### Customer profiles

![Customer profile overview](docs/screenshots/03-customer-profile-1.png)

![Customer profile details](docs/screenshots/03-customer-profile-2.png)

![Customer profile history](docs/screenshots/03-customer-profile-3.png)

### Leads

![Engage leads](docs/screenshots/04-leads.png)

### Campaigns

![Engage campaigns](docs/screenshots/05-campaigns.png)

### Recurring campaigns

![Engage recurring campaigns](docs/screenshots/06-recurring-campaigns.png)

### Analytics

![Engage analytics](docs/screenshots/07-analytics.png)

### Knowledge base

![Engage knowledge base](docs/screenshots/08-knowledge-base.png)

### Operations

![Engage operations](docs/screenshots/09-operations.png)

### Settings

![Engage settings](docs/screenshots/10-Settings.png)

## Business problem and solution

Small teams handling WhatsApp enquiries and targeted outreach can lose customer context, miss purchase intent or follow-ups, and send messages without the right consent or timing. Engage combines customer records and a shared inbox with approved-template campaigns, source-linked AI interpretation, CRM tasks and leads, and auditable delivery evidence. Deterministic server and database rules decide whether a message may be sent.

## Core features

| Business area | Implemented functionality |
| --- | --- |
| Customers | Records, CSV import, tags and static segments, consent history, marketing restrictions, contact preferences, activity. |
| Inbox | Signed WhatsApp inbound webhooks, message and receipt history, staff replies, assignment, unread state, handoff and human takeover. |
| Outreach | Approved-template campaigns with eligibility preview, scheduling, pause/resume/cancel and recipient outcomes; daily recurring campaign generation. |
| Intelligent engagement | English, Hindi and Hinglish intent classification, contextual verified-knowledge replies, source-linked memory and decisions, clarification, human handoff and eligible autonomous replies. |
| CRM | Purchase-evidence leads, lifecycle and source evidence, customer-requested follow-up tasks, separate dispatch/delivery evidence. |
| Oversight | KPI analytics with mock/live scope, knowledge management, communication policy settings and protected job operations. |

## Technology stack

- **Frontend:** React 19, TypeScript, Vite 6, React Router 7, TanStack Query, Tailwind CSS 3, Recharts, GSAP, Lucide, Supabase JS, Vitest.
- **Backend:** Node.js 22, TypeScript, Express 5, Zod 4, Supabase JS, `@google/genai`, Meta WhatsApp Cloud API, Vitest and Supertest.
- **Data/identity:** Supabase PostgreSQL, versioned SQL migrations, Supabase Auth, PostgreSQL-backed queues and leases; embedded PostgreSQL SQL tests.
- **Hosting:** Vercel frontend; separate Northflank API and persistent worker; Supabase database/Auth; Meta and Gemini APIs.

## System architecture

```mermaid
flowchart LR
  Staff[Staff browser] --> Web[React app on Vercel]
  Web -->|Bearer token / REST| API[Express API on Northflank]
  API -->|Verify identity| Auth[Supabase Auth]
  API <-->|Data and jobs| DB[(Supabase PostgreSQL)]
  Meta[Meta WhatsApp Cloud API] -->|Signed webhooks| API
  API -->|Authorized manual sends| Meta
  Worker[Persistent Northflank worker] <-->|Lease jobs and commit outcomes| DB
  Worker -->|Eligible sends| Meta
  Worker -->|Bounded AI requests| Gemini[Gemini]
```

The backend is a modular monolith with separate HTTP and worker processes. External clients have mockable interfaces. Supabase Auth identifies staff; active `staff_profiles` records determine admin/agent permissions. CRM data is accessed through authorized server operations.

## End-to-end customer engagement

```mermaid
sequenceDiagram
  participant C as Customer
  participant M as Meta
  participant A as API
  participant D as PostgreSQL
  participant W as Worker
  participant G as Gemini
  participant S as Staff
  C->>M: WhatsApp message
  M->>A: Signed webhook
  A->>A: Verify signature and validate event
  A->>D: Persist deduplicated webhook job
  W->>D: Lease job and persist inbound message
  W->>D: Queue source-linked engagement job
  W->>G: Classify and draft with bounded context
  W->>D: Apply decision and policy checks
  alt Eligible autonomous reply
    W->>D: Reserve unique outbound message
    W->>M: Send reply
    M-->>A: Status webhook
    A->>D: Persist receipt
  else Human review
    S->>A: Review inbox, handoff, lead or follow-up
  end
```

### AI, memory and lead management

AI classifies intent, extracts explicit interests and preferences, drafts grounded text, and suggests a next action. Source-linked memory tracks requirements, budgets, language preferences, commitments and requested times; newer or contradictory evidence resolves older active values. Factual replies require admin-verified knowledge articles and citations. Missing/conflicting grounding, uncertain intent, provider failure and sensitive or unsupported requests can lead to human review. Customer content is untrusted, and AI does not grant consent or authorize dispatch. Automated replies are identified as automated.

Explicit affirmative purchase evidence can create or reuse a source-linked active lead through a database gate; negative, hypothetical and ambiguous wording does not qualify. Staff manage lead lifecycle and conversion. Human takeover stops autonomous conversation replies. A requested follow-up can create a CRM task and eligible utility-template job, but task completion is distinct from provider acceptance, delivery and read receipts.

### Campaign lifecycle

An admin selects a stored approved template, segment and parameters, previews current eligibility, then schedules a one-time campaign. Scheduling snapshots recipients; each later reservation rechecks eligibility, policy, template and account identity. Campaigns can be paused, resumed or cancelled. Recipient outcomes are distinct from current eligibility. A daily recurring definition stores its timezone, schedule and target ceiling in PostgreSQL; the worker generates dated occurrences and records execution history. The target is a ceiling, not a delivery guarantee.

### Durable jobs and communication safeguards

PostgreSQL stores webhook, engagement, campaign, follow-up and recurring work. Workers use leases, bounded attempts and expired-lease recovery. Source keys and unique reservations provide replay and retry idempotency. Uncertain provider submissions require operator reconciliation and are **not automatically resent**. Receipts update delivery state independently.

Outbound rules check effective consent and opt-outs, customer/test mode, approved templates and the WhatsApp 24-hour service window, takeover, contact hours, cooldowns, frequency and daily capacity. Marketing restrictions and global consent revocations are distinct. Restricted live mode enforces an explicit E.164 recipient allowlist at the Graph send boundary. Real-customer contact requires authorization. Webhook signatures are checked against the original body before processing. Zod validates untrusted input; admin routes require an admin profile. Secrets remain server-side, and logs use sanitized codes rather than raw customer messages.

## Database and repository structure

The **27 ordered SQL files** in [`supabase/migrations/`](supabase/migrations/) define staff profiles, customers and consent, segments, conversations/messages, templates/campaigns, leads/follow-ups, knowledge/memory, decisions, policy settings, analytics and durable job functions. Apply them in filename order. The hosted ledger matched the then-current 25 migrations during Phase 11; verify the two later migrations and deployed revision before a new demonstration.

```text
backend/src/         Express features, validation, services, repositories, API and worker
frontend/src/        React routes, shared UI, API integration and tests
supabase/migrations/ Versioned PostgreSQL schema and policy functions
supabase/tests/      Embedded PostgreSQL regression runners
docs/                Feature contracts, operations and deployment evidence
```

## Local installation and development

Use Node.js **22.13.0 or later in the 22.x line** and npm. Authenticated workflows need a configured Supabase project, applied migrations, an Auth user and an active staff profile; see [`docs/database.md`](docs/database.md). Keep `.env` files local.

```powershell
cd backend
npm ci
Copy-Item .env.example .env
npm run dev
```

In separate terminals, run `npm run build` then `npm run worker` from `backend/`, and run the frontend:

```powershell
cd frontend
npm ci
Copy-Item .env.example .env.local
npm run dev
```

The API health endpoint is `http://127.0.0.1:3000/api/v1/health`. Configure `CORS_ORIGINS` for the frontend origin. Mock messaging and disabled autonomous processing/replies are defaults. Review [`docs/operations.md`](docs/operations.md), [`docs/whatsapp.md`](docs/whatsapp.md) and [`docs/communication-policy.md`](docs/communication-policy.md) before enabling messaging.

### Environment variables

These are the exact names in the example files. Replace placeholders locally; never commit values. Enabling an integration can make additional values required.

```dotenv
# backend/.env
NODE_ENV=development
HOST=127.0.0.1
PORT=3000
CORS_ORIGINS=http://localhost:5173
LOG_LEVEL=info
SUPABASE_URL=<supabase-url>
SUPABASE_PUBLISHABLE_KEY=<publishable-key>
SUPABASE_SECRET_KEY=<server-only-secret-key>
WHATSAPP_MODE=mock
WHATSAPP_GRAPH_VERSION=v27.0
WHATSAPP_PHONE_NUMBER_ID=<phone-number-id>
WHATSAPP_BUSINESS_ACCOUNT_ID=<business-account-id>
WHATSAPP_ACCESS_TOKEN=<server-only-access-token>
META_WEBHOOK_VERIFY_TOKEN=<server-only-verify-token>
META_APP_SECRET=<server-only-app-secret>
WHATSAPP_LIVE_SEND_ENABLED=false
WHATSAPP_LIVE_TEST_MODE=false
WHATSAPP_LIVE_TEST_RECIPIENTS=<authorized-e164-allowlist>
CAMPAIGN_DAILY_SEND_LIMIT=1000
CAMPAIGN_CUSTOMER_COOLDOWN_HOURS=24
ENGAGEMENT_FOLLOW_UP_TEMPLATE_ID=<approved-utility-template-id>
ENGAGEMENT_LIVE_SEND_ENABLED=false
ENGAGEMENT_AUTO_PROCESS_ENABLED=false
ENGAGEMENT_AUTO_REPLY_ENABLED=false
ENGAGEMENT_CUSTOMER_DAILY_CAP=3
ENGAGEMENT_REACTIVE_MINUTE_CAP=5
ENGAGEMENT_REACTIVE_HOUR_CAP=30
GEMINI_API_KEY=<server-only-api-key>
GEMINI_MODEL=<model-name>
GEMINI_TIMEOUT_MS=30000
ENGAGEMENT_AI_PIPELINE_TIMEOUT_MS=120000
```

```dotenv
# frontend/.env.local — public build-time values only
VITE_SUPABASE_URL=<supabase-url>
VITE_SUPABASE_PUBLISHABLE_KEY=<publishable-key>
VITE_API_BASE_URL=http://127.0.0.1:3000
```

`VITE_` values enter the browser build and must contain no secrets. The deployed frontend uses the Northflank API URL and Supabase Auth allowed site/redirect URLs. Set the frontend origin in API CORS, run the API with `HOST=0.0.0.0`, and keep the Northflank worker as a separate persistent service. Meta and Gemini calls originate server-side.

## Testing and verification

**Latest local evidence (Phase 15A audit):** backend typecheck, lint, build and **424 tests** passed; frontend typecheck, lint, build and **54 tests** passed. The offline synthetic evaluator matched **31/32** expected actions; the ambiguous `followup-hinglish` case asks for clarification. The conversational extension and relevant embedded PostgreSQL lifecycle suites passed. External integrations were mocked or synthetic. Reproduce package checks using `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm test`, and `npm run build` in each package. See [final evaluation](docs/AI_EVALUATION.md#phase-15b-final-evidence-summary) and [`supabase/tests/`](supabase/tests/).

**Manual hosted evidence (Phase 11 recruiter demonstration scope):** the migration ledger matched all 25 repository migrations. Authentication, CORS, SPA routing and database retrieval were verified. Restricted live WhatsApp inbound/outbound messaging, autonomous AI replies with high purchase intent classification and lead generation, and one-time and recurring campaign message delivery were verified manually. These checks do not establish production-scale reliability.

**Later restricted live results reported by the tester:** English, Hindi and Hinglish conversations, contextual comparisons, customer budget recall and updates through INR 700, personalized recommendations, purchase evidence on an existing lead, sales-assistance handoff, relative scheduling, and safety scenarios were tested. The tester reports receiving the automated follow-up due 22 December 2026 at 11 AM IST on time. These reports were not independently replayed against hosted records in Phase 15B. See the [evidence breakdown](docs/AI_EVALUATION.md#phase-15b-final-evidence-summary).

## Known limitations and future improvements

- Human-scored AI response naturalness, personalization and diversity remain unverified despite local refinements and tester-reported restricted live successes.
- The final false-positive follow-up safety fix passed local persistence tests; its hosted retest is unverified.
- The tester reports one on-time live automated follow-up; independent receipt and hosted revision evidence were not reviewed in Phase 15B.
- 450–500-recipient daily throughput, account limits and multi-worker load remain unvalidated; KPI reporting does not autonomously optimize campaign targeting.
- The current free-tier deployment is for restricted personal demonstration, not commercial operations.

Phase 14 conversational improvements passed local regressions and targeted synthetic Gemini evaluation. Later restricted live observations are tester-reported; live purchase-reply correction also encountered Gemini HTTP 503 errors confirmed in worker logs. Human quality scoring, current hosted migration/revision parity and production-scale reliability remain open. See [final evaluation](docs/AI_EVALUATION.md#phase-15b-final-evidence-summary), [human review worksheet](docs/PHASE_14_HUMAN_REVIEW.md) and [operations](docs/operations.md).

## Author

**Sambhav Gupta** — internship project. [GitHub profile](https://github.com/Sambhav-Gupta12).
