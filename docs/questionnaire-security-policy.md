# Questionnaire Security Policy

## Authentication, Authorization & CSRF
- Every `/api/applications/:id/questionnaire*` route in `server/routes/phase13-routes.ts` enforces:
  - `requireAuthenticatedCaller` (unauthenticated requests fail closed).
  - `ExtractionRepository.verifyApplicationOwnership` (prevents cross-applicant IDOR).
  - `isTrustedMutationOrigin` CSRF checks on all `POST` endpoints.
  - Per-route rate limiting (`checkRateLimit`).
  - Strict UUID validation (`questionnaireUuidSchema`) and Zod request schemas.
  - `Cache-Control: private, no-store, max-age=0` on all questionnaire responses.

## Injection & Data Exposure Prevention
- Condition evaluator uses strictly allowlisted AST operators (zero `eval`, zero dynamic SQL).
- Generative UI renderer validates every block with Zod (`generativeUiBlockSchema`) and fails closed to `null` for unknown component types or invalid props.
- Groq structured extraction receives only minimal non-sensitive metadata (`fieldKey`, `label`, `allowedOptions`) and sanitizes outputs through `sanitizeGroqExtractionCandidates`.
- Sensitive KYC values are never saved in browser `localStorage`.
- Prepared confirmation actions expire after 15 minutes, verify ownership + revision + idempotency key, and gate sensitive/compliance changes behind explicit confirmation.

## Honest External Security Blockers
- Direct Supabase PostgreSQL inspection and RLS verification for `https://iuaezgsihmpenjtswzwa.supabase.co` are unavailable in this sandbox.
- `ENABLE_LIVE_ONBOARDING` remains `"false"` by default until `supabase/inspection/00_readonly_audit.sql` and remediation drafts are reviewed and applied in staging/production.
