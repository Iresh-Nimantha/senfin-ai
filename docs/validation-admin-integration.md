# Validation Admin Integration

## Compatibility with Shared Admin Dashboard
Phase 14 preserves full compatibility with the existing Senfin CDS Admin Dashboard tables (`onboarding_applications`, `application_details`, `senfin_documents`, `senfin_extracted_fields`, `extraction_jobs`, `category_confirmations`, `compliance_answers`, `senfin_consents`, `senfin_audit_events`, `broker_application_assignments`, `broker_messages`).

## Legacy Table & Function Review Status
The sandbox cannot connect directly to production Supabase PostgreSQL (`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` unset, `ENABLE_LIVE_ONBOARDING=false`). Therefore:
- Compatibility of previously noted tables (`validation_runs`, `validation_results`, `rule_set_versions`, `cross_document_checks`) with the UUID-based onboarding schema remains **unverified** against live production DDL.
- Existing RPCs (`check_submission_confirmations`, `save_application_details`, `submit_reviewed_application`, `protect_broker_status`) were **not** modified or called blindly.

## Proposed Review-Only Migration Draft
`supabase/migrations/0012_validation_confirmation_review.sql` provides an additive, review-only draft schema for storing versioned validation runs, sanitized validation results, and category confirmation snapshots. It has **not** been executed in production.

## Staff Review Workflows
Items classified `requires_staff_review` (such as `pep_declaration = yes` or unrecognized bank entries) expose stable reason codes, category keys, and masked hints so the Admin Dashboard can queue manual compliance decisions without exposing raw KYC secrets in logs.
