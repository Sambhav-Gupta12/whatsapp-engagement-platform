# Repository instructions

- Read CONTEXT.md and PROGRESS.md before starting a task. Work within the requested phase. Update PROGRESS.md after each phase with actual verification results and blockers. Update CONTEXT.md for material changes.
- Keep the frontend and backend separate. Organize the backend as a modular monolith with feature routes, validation, services, and repositories where useful. Keep integration clients behind mockable interfaces and persist jobs in PostgreSQL for the separate worker.
- Validate untrusted input with Zod at boundaries. Use deterministic rules for authorization, consent, opt-outs, WhatsApp windows and templates, sending limits, and scheduling. Verify webhook signatures before processing and design for deduplication, idempotency, and bounded retries.
- Keep secrets, service-role credentials, raw customer messages, and personal data out of source control and logs. Protect admin routes. Use only the official WhatsApp API and require authorization before contacting real customers.
- Ground AI in verified business facts. Treat customer content as untrusted, keep AI outside policy decisions, and identify automated responses transparently.
- Version SQL migrations. Keep changes focused and run backend typecheck, lint, tests, and build before marking a phase complete. Mock external integrations in tests and record what actually ran.
