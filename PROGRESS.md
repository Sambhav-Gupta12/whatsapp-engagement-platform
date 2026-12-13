# Project progress

Read CONTEXT.md for project requirements and the roadmap.

## Phase 0 — Complete (2026-12-13)

- Initialized local Git on `main`. Added repository instructions, project context, setup documentation, and reserved directories for the frontend, Supabase, and docs.
- Added the Express and TypeScript backend, npm lockfile, ESLint, Prettier, and npm scripts. The API app, HTTP server, and worker have separate entry points.
- Added Zod environment and request validation utilities, centralized JSON errors, request IDs, structured logs, Helmet, CORS allowlisting, and `GET /api/v1/health`.
- Chose Node 22.13+ within the 22.x line, loopback binding by default, and native Node environment loading. Constrained Vitest's Vite dependency to 7.x after npm 10.9.2 hit a peer-resolution error.

### Verification

- Ran on Node 22.17.1 and npm 10.9.2.
- `npm run typecheck`, `npm run lint`, `npm run format:check`, and `npm run build` passed.
- `npm test` passed five Supertest checks covering liveness, security and request ID headers, CORS allowlisting, unknown routes, and malformed JSON.
- `npm run worker` logged its placeholder event and exited successfully.
- A loopback smoke test of `dist/server.js` returned HTTP 200 with `{"status":"ok"}`. An invalid port caused startup to exit with status 1.
- npm reported zero vulnerabilities during dependency installation.

### Pending

No remaining Phase 0 blockers.

## Phase 1 — Implemented (2026-12-13)

- Added the version-controlled PostgreSQL migration covering staff, customers and consent, targeting, templates, campaigns, conversations, handoffs, messages, leads, follow-ups, jobs, memory, business knowledge, and webhook events.
- Enabled RLS on all Phase 1 tables and replaced default table grants. Staff can read only their own active profile. Trusted database administrators provision staff roles. Operational service-role grants are explicit and consent and lead activity records are append-only for that role.
- Added Supabase Auth bearer verification, request-scoped profile lookup with a publishable key and caller JWT, staff role middleware, and the protected `/api/v1/auth/me` and `/api/v1/admin/access` endpoints. Disabled SDK automatic retries for the staff profile lookup to return dependency failures promptly.
- Added an idempotent local seed with two fictional customers and no outreach grants, plus schema and setup documentation in `docs/database.md`.

### Verification

- `npm run typecheck`, `npm run lint`, `npm test`, `npm run format:check`, and `npm run build` passed on Node 22.17.1. Vitest passed all 17 tests in two files. The auth suite used mocked Supabase HTTP responses.
- Applied the migration in PGlite with synthetic Supabase roles and Auth functions. Replayed the seed twice, verified the two test customers and absence of consent grants, and ran the transactional assertions in `supabase/tests/phase1.sql`. RLS, privilege limits, opt-out ordering, data integrity, and job and webhook deduplication checks passed.

### Pending

- End-to-end verification against a running Supabase stack remains pending. The Docker engine was unavailable and no hosted Supabase instance was used. The database guide documents local setup and how to rerun the SQL assertions.
- Phases 2–10 remain pending. Phase 2 covers customer management, CSV import, segmentation, and consent workflows, including authorization for those operations.
