# Answer Persistence Contract

Implemented in `server/questionnaire/answer-persistence.ts`.

## Prepare-and-Confirm Two-Step Protocol
1. **`POST /api/applications/:id/questionnaire/prepare-answers`**
   - Verifies trusted origin, rate limit, authenticated caller, and application ownership.
   - Checks `expectedRevision === currentRevision` (`REVISION_CONFLICT` on mismatch).
   - Validates every submitted field server-side via `validateQuestionnaireAnswer`.
   - Rejects unallowed fields (`FIELD_NOT_ALLOWED`) and invalid payloads (`VALIDATION_FAILED`).
   - Computes cascading field invalidations (`invalidatesFields`) and affected category invalidations (`invalidatesCategories`).
   - Issues an expiring `PreparedActionRecord` (15-minute TTL) bound to `userId`, `applicationId`, `idempotencyKey`, and `expectedRevision`.

2. **`POST /api/applications/:id/questionnaire/confirm-answers`**
   - Re-verifies ownership, `applicationId`, `idempotencyKey`, expiry (`EXPIRED`), and revision (`REVISION_CONFLICT`).
   - Returns `{ duplicateReplay: true }` on repeated idempotent submission without duplicate writes.
   - Blocks persistence if sensitive or compliance fields are included and `confirmSensitiveFields === false` (`SENSITIVE_CONFIRMATION_REQUIRED`).
   - Clears invalidated downstream fields (e.g., `bank_branch` when `bank_name` changes) from Phase 12 state and clears confirmed keys from the draft store.
   - Syncs confirmed values into Phase 12 `server/reconciliation/repository.ts` so Phase 12 and Phase 13 share one consistent revision and confirmation store.

## Supabase Integration Status
When `supabase` is configured **and** `ENABLE_LIVE_ONBOARDING=true`, persistence invokes the existing `save_application_details` RPC (`p_application_id`, `p_answers_patch`, `p_expected_revision`) and upserts compliance answers into `compliance_answers`. When `ENABLE_LIVE_ONBOARDING=false` (current sandbox default pending DB audit), state persists safely in the owner-scoped process-local sidecar and reports `persistenceMode: 'sidecar_schema_pending'`. No unapproved production migrations have been applied.
