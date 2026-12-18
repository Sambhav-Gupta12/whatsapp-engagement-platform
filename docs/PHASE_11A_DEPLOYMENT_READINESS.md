# Phase 11A deployment readiness (2026-12-18)

## Verification

- Backend: typecheck, lint, format check, 206 tests in 23 files, and production TypeScript build passed.
- Frontend: typecheck, lint, format check, 46 tests in 14 files, and production build passed.
- All 15 existing `supabase/tests/run-*.mjs` embedded PostgreSQL runners passed. `git diff --check` passed.
- No hosted deployment, data change, remote migration, campaign execution, or message send was performed. Deployed integration and live automated follow-up delivery remain unverified; the latter awaits Meta utility template approval.

## Deployment contract

Use Node.js `^22.13.0` for the backend. Install dependencies and run `npm run build` in `backend/`; run the API with `npm start` and a separate persistent worker service with `npm run worker`. Set `HOST=0.0.0.0` and the platform's `PORT` for the API. The API health route is `GET /api/v1/health`; Meta verification and signed events use `GET/POST /api/v1/webhooks/whatsapp`. Deploy the frontend as static output from `frontend/npm run build` (`dist/`). Its Vite environment is embedded at build time.

Required production API/worker names: `NODE_ENV`, `HOST`, `PORT`, `CORS_ORIGINS`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `WHATSAPP_MODE`. Live mode additionally needs `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_BUSINESS_ACCOUNT_ID`, `WHATSAPP_ACCESS_TOKEN`, `META_WEBHOOK_VERIFY_TOKEN`, and `META_APP_SECRET`. Restricted live operation needs `WHATSAPP_LIVE_TEST_MODE`, `WHATSAPP_LIVE_TEST_RECIPIENTS`, and the existing send-enable flags only when expressly authorized. Gemini processing needs `GEMINI_API_KEY` and `GEMINI_MODEL` when enabled. Frontend build needs `VITE_API_BASE_URL`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`. Configure the frontend origin in `CORS_ORIGINS` and the hosted Supabase Auth allowed redirect/site URLs.

## Readiness and blockers

- The API and worker have separate entry points, environment validation, signal handling, and PostgreSQL job leases/recovery. The Graph client checks the restricted-recipient allowlist at the send boundary. Secrets and `.env` files are gitignored.
- No platform-specific API, worker, or static-site deployment manifests exist. The target host, service settings, domains, and hosted Supabase Auth/CORS configuration must be supplied in Phase 11B/C. Keep the worker as a persistent service, separate from the API.
- The frontend API client falls back to localhost when `VITE_API_BASE_URL` is missing; a production build must explicitly supply it. The frontend Supabase URL and publishable key must also be provided. These are deployment configuration blockers, not failed local code checks.
- Hosted migration status cannot be established without authorized read access. The versioned repository migrations run through `20261218000100_staff_lookup_service_role_select.sql`; compare the hosted migration ledger and apply any missing versions during Phase 11B, especially the forward migrations dated 2026-12-17 and 2026-12-18. No remote migration was applied here.
- Pre-existing uncommitted campaign-detail UI and style changes plus `PROGRESS.md` were present at the start of Phase 11A. They passed the local checks. No implementation change was needed in this phase.

Recommended order: choose platform and configure secrets/domains; verify and apply pending database migrations; deploy API and persistent worker with restricted sending still disabled; deploy the frontend with production Vite values; configure Supabase Auth, CORS, and Meta webhook; perform Phase 11D deployed read and integration verification. Keep automated follow-up live verification pending template approval.
