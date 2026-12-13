# WhatsApp Customer Engagement and Lead Management

An internship evaluation project for WhatsApp outreach, conversations, and lead management. Phases 0 and 1 provide the backend, database, and staff authentication foundations.

## Setup

Use Node.js 22.13 or later in the 22.x line and npm. From the repository root in PowerShell, run:

```powershell
cd backend
npm ci
Copy-Item .env.example .env
npm run dev
```

Visit `http://127.0.0.1:3000/api/v1/health` or run:

```powershell
Invoke-RestMethod http://127.0.0.1:3000/api/v1/health
```

The endpoint reports API process liveness. The server loads the optional `backend/.env` file and validates its configuration at startup. By default it binds to loopback, writes JSON logs, and allows same-origin requests. Set `CORS_ORIGINS` to a comma-separated list of browser origins when cross-origin access is needed.

## Checks and runtime

Run these commands from `backend/`.

```powershell
npm run typecheck
npm run lint
npm test
npm run format:check
npm run build
npm start
```

After building, run `npm run worker` with Supabase configured to process persistent WhatsApp webhook jobs.

`backend/src/app.ts` constructs the Express app for the server and tests. `backend/src/server.ts` owns the HTTP listener. The frontend directory is reserved for Phase 9.

See [Database and authentication](docs/database.md) for Supabase setup, role provisioning, the protected endpoints, and SQL tests. [CONTEXT.md](CONTEXT.md) tracks the roadmap and [PROGRESS.md](PROGRESS.md) records verification results.

See [Customer API](docs/customers.md) for the Phase 2 endpoints, CSV format, consent rules, and examples.

See [WhatsApp Cloud API and webhooks](docs/whatsapp.md) for the Phase 3 configuration, outbound policy, webhook endpoints, and worker behavior.
