# Submission Security Policy

## Defense-in-Depth Controls

1. **Authentication & Ownership**: Every `/api/applications/:id/*` route in `server/routes/phase15-routes.ts` validates UUID path parameters (`submissionUuidSchema`), authenticates callers via `requireAuthenticatedCaller`, and checks ownership via `ExtractionRepository.verifyApplicationOwnership`. Cross-user requests return `403`.
2. **CSRF / Origin Protection**: All state-mutating `POST` routes enforce `isTrustedMutationOrigin(req.headers.origin)` and reject untrusted origins with `403`.
3. **Rate Limiting**: Per-IP rate limits protect mutations (`consent-prep`: 30/min, `consent-confirm`: 30/min, `sub-prep`: 20/min, `sub-commit`: 10/min), returning `429` with `retryAfterSeconds`.
4. **Fail-Closed Live Gate**: `POST /api/applications/:id/submit` returns `403 LIVE_SUBMISSION_GATE_CLOSED` whenever `ENABLE_LIVE_ONBOARDING` is `false` (default).
5. **Explicit Consent & Submission Authorization**: Rejects `explicitConfirmation: false` (`EXPLICIT_CONFIRMATION_REQUIRED`) and missing `explicitSubmissionAuthorization` / `acknowledgedReviewTerms` (`EXPLICIT_AUTHORIZATION_REQUIRED`). Mandatory declarations cannot be declined (`MANDATORY_DECLINE_FORBIDDEN`).
6. **LLM Privilege Isolation**: All 15 Phase 15 agent tools (11 new + 4 reused; 108 unique tools total) are read-only inspection or short-lived preparation tools. No tool accepts legal consent, commits submission, or transitions status to `under_review` or `approved`.
7. **Snapshot Tamper Detection**: Server recomputes SHA-256 `snapshotHash` inside the locked transaction and aborts with `SNAPSHOT_MISMATCH` on any divergence.
8. **Input Validation**: Request bodies are strictly parsed with Zod (`server/consent/schemas.ts`, `server/submission/schemas.ts`).
9. **Sensitive Data Handling**: Model projections mask NIC/bank numbers (`projectSummaryForModel`); receipts exclude raw identity/financial numbers; audit events log metadata/hash prefixes rather than raw PII; responses use `Cache-Control: private, no-store, max-age=0`.
10. **Download Safety**: Acknowledgment receipt export uses client-side Blob download (no `window.open` / `window.alert`).

## Remaining Production Security Prerequisites

- Execute read-only audit of live Supabase RLS policies and `SECURITY DEFINER` functions (`search_path = pg_catalog, public`) listed in `0013_submission_consent_handover_review.sql`.
- Obtain legal sign-off for English, Sinhala, and Tamil agreement text before flipping `approvalStatus` from `pending_approval` to `approved`.
- Enable PostgreSQL transaction-level locking (`SELECT ... FOR UPDATE`), unique constraints, and `REVOKE UPDATE, DELETE` on `public.submission_snapshots` before opening `ENABLE_LIVE_ONBOARDING`.
