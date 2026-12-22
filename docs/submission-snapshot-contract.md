# Submission Snapshot Contract

## Purpose

Defines the immutable, server-generated `ApplicationSubmissionSnapshot` produced by `buildApplicationSubmissionSnapshot` (`server/submission/submission-snapshot.ts`) at commit time and persisted atomically inside the submission transaction.

## Schema (`SUBMISSION_SNAPSHOT_SCHEMA_VERSION = '1.0.0'`)

- **Metadata**: `schemaVersion`, `submissionId`, `submissionSequence`, `applicationId`, `ownerUserId`, `applicationRevision`, `rulesVersion`, `consentRegistryVersion`, `validationRunId`, `submittedAt`.
- **Confirmed Answers**: Sorted map of field keys to `{ categoryKey, value, origin, isConfirmed, questionVersion }`. Array values are flattened deterministically; exact strings (including leading zeros such as `"00123456"`) are preserved verbatim.
- **Compliance Answers**: Dedicated sorted map of all `categoryKey === 'compliance'` field values (such as `pep_declaration`, `fatca_declaration`, `crs_declaration`).
- **Active Documents**: Array of non-replaced documents (`!isReplaced`), sorted by `(documentType, version)`, containing `{ documentId, documentType, version, checksum, qualityVerdict }`. Raw file bytes are excluded.
- **Category Confirmation Hashes**: Sorted map of required category keys to their canonical Phase 14 confirmation SHA-256 hashes.
- **Consent Records**: Active consent acceptances sorted by `consentKey` with `{ consentKey, accepted, textVersion, contentHash, language, acceptanceMethod }`.
- **Staff Review Routing**: `{ reviewQueue, staffReviewFlags }` with sorted flags.
- **Integrity Digest**: `snapshotHash` (64-character lowercase SHA-256 hex digest).

## Canonical Hashing Rules

1. `canonicalSort` recursively sorts object keys lexicographically while preserving array order.
2. `snapshotHash` hashes the canonicalized payload containing `schemaVersion`, `applicationId`, `applicationRevision`, `rulesVersion`, `consentRegistryVersion`, `confirmedAnswers`, `complianceAnswers`, `activeDocuments`, `categoryConfirmationHashes`, `consentRecords`, and `staffReviewRouting`.
3. Volatile fields (`submissionId`, `submissionSequence`, `validationRunId`, `submittedAt`) are intentionally **excluded** from `snapshotHash` so provisional pre-commit hashes match final commit hashes byte-for-byte.

## Database Immutability Plan

In `supabase/migrations/0013_submission_consent_handover_review.sql` (review-only draft), `public.submission_snapshots` enforces `snapshot_hash ~ '^[a-f0-9]{64}$'`, `UNIQUE (application_id)`, `UNIQUE (owner_user_id, application_id, idempotency_key)`, and recommends `REVOKE UPDATE, DELETE ON public.submission_snapshots FROM authenticated, anon`.
