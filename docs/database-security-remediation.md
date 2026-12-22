# Database Security Remediation (Phase 18.1)

**Shared Supabase Project:** `https://iuaezgsihmpenjtswzwa.supabase.co`
**Execution Safety:** Zero production migrations executed. All edits are review-only SQL drafts verified by static non-commented SQL assertions in `tests/phase18.test.ts`.

## Initial Findings (Critical Catch)

Deep inspection of the raw SQL files uncovered that earlier grep counts had matched **commented-out** SQL statements:

- `0013_submission_consent_handover_review.sql`: RLS and `REVOKE` were commented out.
- `0014_communication_notifications_realtime_review.sql`: RLS and Realtime guidance were commented out.
- `0015_corrections_resubmission_review.sql`: RLS for all 5 correction tables was commented out.
- `0011_reconciliation_conflicts_review.sql` & `0012_validation_confirmation_review.sql`: RLS and SELECT policies existed, but explicit `REVOKE ALL ... FROM PUBLIC, anon;` and mutation revokes from `authenticated` were missing.

## Actual Remediation Applied

1. **`0011_reconciliation_conflicts_review.sql`:** Added active `REVOKE ALL ... FROM PUBLIC, anon;`, revoked `INSERT, UPDATE, DELETE, TRUNCATE, TRIGGER, REFERENCES` from `authenticated`, granted `SELECT` only, and documented staff RBAC SELECT policy gated on live `broker_can_access(uuid)`.
2. **`0012_validation_confirmation_review.sql`:** Added active least-privilege `REVOKE`/`GRANT SELECT` statements across all 4 validation/history tables and staff RBAC checklist.
3. **`0013_submission_consent_handover_review.sql`:** Activated `ENABLE ROW LEVEL SECURITY` on `submission_snapshots` and `submission_handover_outbox`; revoked all privileges from `PUBLIC, anon` and all mutations from `authenticated`; granted owner-only `SELECT` on `submission_snapshots` (zero client access to outbox); added active `prevent_submission_snapshot_mutation()` immutability trigger (`BEFORE UPDATE OR DELETE`).
4. **`0014_communication_notifications_realtime_review.sql`:** Activated `ENABLE ROW LEVEL SECURITY` on `broker_message_reads`, `senfin_notifications`, and `senfin_notification_preferences`; enforced least-privilege grants and recipient/owner policies (`in_app_enabled = true` check enforced); preserved Realtime broadcast prohibition for KYC data.
5. **`0015_corrections_resubmission_review.sql`:** Activated `ENABLE ROW LEVEL SECURITY` on all 5 correction tables; revoked all privileges from `PUBLIC, anon` and all client mutations from `authenticated`; added applicant ownership `SELECT` policies joining `onboarding_applications.user_id = auth.uid()`; added active `prevent_correction_event_mutation()` append-only trigger on `correction_request_events`.

## Remaining External Blocker

Direct read-only Postgres catalog inspection (`supabase/inspection/00_readonly_audit.sql`) and live RLS role tests (`anon`, applicant A/B, reviewer, unauthorized staff) cannot execute from this sandbox (`directDatabaseAuditConnected: false`).
