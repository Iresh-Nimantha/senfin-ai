# Submission Admin Integration

## Separate Admin Dashboard Boundary

Phase 15 preserves the architectural separation between the applicant-facing onboarding assistant and the authorized Senfin Admin Dashboard. Applicant routes cannot invoke staff transitions (`under_review`, `approved`, `rejected`) or read other applicants' records.

## Shared Data Contracts for Staff Review

Committed submissions expose structured, tamper-evident artifacts ready for Admin Dashboard consumption once live Supabase persistence is connected:

- **Immutable Snapshot** (`public.submission_snapshots` draft): full sorted `confirmedAnswers`, `complianceAnswers`, `activeDocuments` checksums/versions, `categoryConfirmationHashes`, active `consentRecords`, `rulesVersion`, `consentRegistryVersion`, and SHA-256 `snapshotHash`.
- **Handover Outbox** (`public.submission_handover_outbox` draft): `broker.handover.requested` events carrying `reviewQueue` (`assigned_adviser` or `unassigned_review_queue`) and sorted `staffReviewFlags`.
- **Consent History**: append-only `senfin_consents` records preserving invalidated prior acceptances with `invalidation_reason` and `invalidated_at`.
- **Sanitized Audit Trail**: `SubmissionAuditEvent` entries (`final_review_prepared`, `consent_accepted`, `consent_invalidated`, `submission_prepared`, `submission_committed`, `submission_rejected`, `submission_duplicate_recovered`, `broker_handover_created`, `broker_handover_delivery_failed`, `application_status_transitioned`).

## Existing Database Objects Requiring Audit

Before connecting the Admin Dashboard directly to Phase 15 tables in production, a DBA must inspect (read-only) these existing database tables and functions listed in `supabase/migrations/0013_submission_consent_handover_review.sql`:

- **Tables**: `public.submissions`, `public.status_history`, `public.consents`, `public.applications`, `public.validation_runs`, `public.validation_results`.
- **Functions**: `public.submit_reviewed_application`, `public.save_application_details`, `public.check_submission_confirmations`, `public.protect_broker_status`, `public.broker_can_access`, `public.broker_has_permission`, `public.broker_owns_application`, `public.get_my_broker_information`, `public.is_submitted_document`.

## Migration Status

`0013_submission_consent_handover_review.sql` is a **review-only draft** and has **not** been executed against Supabase.
