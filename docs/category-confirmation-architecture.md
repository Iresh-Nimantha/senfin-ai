# Category Confirmation Architecture

Implemented under `server/confirmation/`.

## Core Modules
- `server/confirmation/types.ts` — Snapshot, preparation, confirmation, and invalidation contracts.
- `server/confirmation/confirmation-snapshot.ts` — Canonical sorted JSON serialization and SHA-256 hashing.
- `server/confirmation/confirmation-policy.ts` — Deterministic confirmation eligibility gate (`evaluateCategoryConfirmationEligibility`).
- `server/confirmation/confirmation-repository.ts` — History-preserving owner-scoped store with idempotency cache and preparation TTL.
- `server/confirmation/confirmation-invalidation.ts` — Targeted hash-comparison invalidation (`reconcileConfirmationInvalidations`).
- `server/confirmation/category-confirmation-service.ts` — Two-step `prepareCategoryConfirmation` and `confirmCategoryWithSnapshot` workflow.

## Two-Step Prepare-and-Confirm Flow
1. **Prepare (`POST /api/applications/:id/categories/:category/prepare-confirmation`)**: Verifies category eligibility (no blocking errors, no active processing jobs, no unresolved conflicts), builds canonical snapshot hash, records a time-bounded `preparationId`, and binds `idempotencyKey` and `expectedRevision`.
2. **Confirm (`POST /api/applications/:id/categories/:category/confirm`)**: Requires `explicitConfirmation === true`, matching `ownerUserId`, matching `expectedRevision`, valid `preparationId`, and exact SHA-256 `snapshotHash` match. Rejects tampering (`SNAPSHOT_MISMATCH`), cross-user calls (`FORBIDDEN`), and missing consent. Replays with the same `idempotencyKey` succeed safely (`idempotentReplay: true`) without duplicating confirmation rows.

## Client Preview Parity
`src/components/validation/ReadinessDialog.tsx` and `src/lib/validation/client-readiness.ts` mirror this workflow in guest preview mode using Web Crypto SHA-256 and explicitly unchecked confirmation checkboxes per category.
