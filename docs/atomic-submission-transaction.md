# Atomic Submission Transaction

## Overview

`executeAtomicSubmissionTransaction` (`server/submission/submission-transaction.ts`) is the single authoritative commit path for CDS application submission. It ensures all checks, immutable snapshot writes, status transitions, handover outbox events, and audit records succeed or fail as one atomic unit.

## Execution Sequence

1. **Explicit Authorization Gate**: Rejects immediately with `EXPLICIT_AUTHORIZATION_REQUIRED` unless both `explicitSubmissionAuthorization` and `acknowledgedReviewTerms` are `true`.
2. **Ownership Check**: Rejects cross-user calls with `FORBIDDEN`.
3. **Idempotency Lookup (Pre-Lock)**: Checks `(ownerUserId, applicationId, idempotencyKey)`. Identical `snapshotHash` replays the original committed receipt (`idempotentReplay: true`) and logs `submission_duplicate_recovered`. Different `snapshotHash` rejects with `IDEMPOTENCY_CONFLICT` (`409`).
4. **Per-Application Lock**: Calls `acquireAppSubmissionLock(applicationId)`; concurrent callers receive `CONCURRENT_SUBMISSION` (`409`). Always released in `finally`.
5. **Duplicate & Editability Guards**: Checks for any existing committed submission (`DUPLICATE_SUBMISSION`) and runs `authorizeApplicantMutation` (`STATUS_TRANSITION_DENIED`).
6. **Prepared Action Verification**: Validates the `PreparedSubmissionAction` exists (`PREPARATION_NOT_FOUND`), belongs to caller/app (`FORBIDDEN`), is not invalidated (`PREPARATION_INVALIDATED`), is within its 10-minute TTL (`PREPARATION_EXPIRED`), matches `expectedRevision` and `context.applicationRevision` (`STALE_REVISION`), matches `rulesVersion` (`RULES_VERSION_CHANGED`), and matches `snapshotHash` (`SNAPSHOT_MISMATCH`).
7. **Evidence & Confirmation Re-Check**: Re-verifies active document versions (`STALE_REVISION`) and required category confirmation hashes (`NOT_READY_FOR_SUBMISSION` / `SNAPSHOT_MISMATCH`).
8. **Fresh Readiness & Status Policy**: Runs `evaluateSubmissionReadiness` inside the lock (`ready_for_submission` required) and verifies `canTransitionApplicationStatus({ from: 'ready_for_review', to: 'submitted', actor: 'applicant' })`.
9. **Snapshot, Reference & Outbox Construction**: Allocates UUID `submissionId`, sequence, CSPRNG `SEN-CDS-2026-XXXXXXXX` reference, final `ApplicationSubmissionSnapshot` (verifying `snapshot.snapshotHash === prep.snapshotHash`), `BrokerSummary`, and `HandoverOutboxEvent` (`broker.handover.requested`).
10. **Atomic Persistence & Rollback**: `persistSubmissionAtomicBundle` writes the submission record, idempotency entry, handover outbox event, consumed preparation marker, and 3 audit events (`submission_committed`, `application_status_transitioned`, `broker_handover_created`). Any failure triggers full rollback and returns `TRANSACTION_ROLLED_BACK` with zero persisted submission or outbox rows.

## Live Production Gate

The Express route `POST /api/applications/:id/submit` fails closed with `403 LIVE_SUBMISSION_GATE_CLOSED` when `ENABLE_LIVE_ONBOARDING` is `false`. In PostgreSQL (see `0013_submission_consent_handover_review.sql`), the equivalent commit must run inside a single SQL transaction with `SELECT ... FOR UPDATE` on `onboarding_applications`.
