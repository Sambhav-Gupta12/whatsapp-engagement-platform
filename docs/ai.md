# Gemini analysis and business knowledge (Phase 6)

Phase 6 uses the official [`@google/genai` SDK](https://googleapis.github.io/js-genai/) through an isolated JSON client. Add `GEMINI_API_KEY` and `GEMINI_MODEL` to `backend/.env` to enable analysis; `GEMINI_TIMEOUT_MS` defaults to 12000. Without a key and model, the protected AI routes return `AI_UNAVAILABLE`. Provider requests have a total timeout and no automatic SDK retries. API keys stay server-side.

## Verified knowledge

Admin-only `/api/v1/knowledge` routes support list, create, detail, replace, verify, and archive. Create and replace accept `articleKey`, `language` (`en`, `hi`, or `hinglish`), `title`, `body`, and `sourceReference`. Replace also requires `expectedVersion`. Verification and archive use `POST /knowledge/:id/verify` or `/archive` with `{"expectedVersion":1}`. Editing a verified article returns it to draft and clears its prior verification. Archived articles cannot be edited or verified. Only verified articles can enter Gemini context.

Keep the source reference tied to evidence the business has checked. Verification is an explicit admin action. The AI service selects a small set of relevant verified articles by terms in the latest inbound message, with English as a fallback language. If no relevant article exists, draft generation returns a safe clarification without calling Gemini.

## Staff analysis routes

These authenticated `POST` routes accept no request body beyond `{}` and return advisory JSON:

| Route | Result |
| --- | --- |
| `/api/v1/ai/conversations/:id/classify` | Intent, language, confidence, rationale, message evidence |
| `/api/v1/ai/conversations/:id/draft-reply` | English, Hindi, or Hinglish draft with verified article citations |
| `/api/v1/ai/conversations/:id/summary` | Summary, key points, open questions, message evidence |
| `/api/v1/ai/conversations/:id/extract` | Explicit customer information with source message IDs |
| `/api/v1/ai/leads/:id/qualification` | Advisory intent and allowed nonterminal lead status suggestion |

The backend fetches recent persisted messages and verified articles. Customer text is passed as marked untrusted data, never as a system instruction. No tools or function calls are supplied to the model. Responses use JSON schema at the provider and Zod validation on return. Citation and evidence IDs must belong to supplied context. Factual answers require verified article citations; unsupported links and numeric claims are rejected. The backend adds an automated-assistant disclosure to every draft. All drafts require human review.

The model cannot write to PostgreSQL or send WhatsApp messages. Lead suggestions are checked against customer evidence and Phase 5 lifecycle rules; they do not change the lead. Authorization, consent, opt-outs, the 24-hour service window, frequency limits, takeover, and sending remain deterministic backend rules. Gemini provider timeouts, rate limits, failures, and malformed responses return stable errors without logging customer content or provider payloads.

## Verification and limits

Run `npm run test:phase6` from the repository root for migration and knowledge-state assertions. Run backend typecheck, lint, tests, format check, and build from `backend`. Tests use mock Gemini responses and fictional English, Hindi, and Hinglish conversations. No live Gemini call or WhatsApp message is part of local verification.

AI outputs remain suggestions. Citation checking proves that IDs came from verified supplied articles; it cannot prove every sentence is factually entailed. Human review is required before a draft is used. Confirm business knowledge ownership, AI data-processing authorization, and the selected model before production use.
# Phase 7.5D structured memory extraction

Extraction now requires a normalized subject and positive, negative, or neutral polarity for each explicit customer statement, alongside its value and inbound source message ID. The prompt excludes hypotheticals, quotes, third-party preferences, mere enquiries, and inferred facts. The service accepts only IDs present in that conversation's inbound context; the database also checks that a structured memory's source is an inbound message belonging to the same customer. The database supplies the observation time from that message rather than the model. English, Hindi, and Hinglish remain supported. Model interpretation is still advisory and can make mistakes; ambiguous evidence should receive human review.
# Provider request diagnostics

Gemini HTTP 400 is treated as a non-retryable `invalid_request`. Operation logs may include only allowlisted structured provider codes and request field paths. Provider messages and raw responses are never logged; an HTTP 400 without safe structured details remains identifiable by status and category only.
