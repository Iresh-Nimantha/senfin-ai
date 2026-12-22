# Database Security Audit (Phase 18)

**Shared Supabase Project:** `https://iuaezgsihmpenjtswzwa.supabase.co`
**Audit Status:** Static SQL & application-contract audit complete. Live Postgres catalog inspection is **BLOCKED** inside the sandbox (`directDatabaseAuditConnected: false`).

## Migration Draft Inventory & RLS Review

All 15 SQL files under `supabase/migrations/` were scanned for `ENABLE ROW LEVEL SECURITY`, `CREATE POLICY`, `REVOKE`, and unguarded `DROP TABLE` statements (zero destructive `DROP TABLE` found).

| Migration File | RLS Statements | Policies | Revokes | Security Assessment |
|---|---:|---:|---:|---|
| `0001_baseline_preconditions.sql` | 0 | 0 | 0 | Precondition checks only. |
| `0002_security_remediation_review.sql` | 1 | 4 | 5 | Baseline remediation draft — review against live grants. |
| `0003_auth_profile_compatibility.sql` | 0 | 0 | 1 | Profile compatibility columns and revoke. |
| `0004_conversation_and_memory.sql` | 3 | 3 | 6 | Applicant-scoped policies drafted. |
| `0005_knowledge_base_pgvector.sql` | 4 | 3 | 3 | Public read / restricted write draft; requires pgvector extension verification. |
| `0006_extraction_compatibility.sql` | 0 | 0 | 1 | Compatibility columns; inherits existing table RLS. |
| `0007_registration_field_registry.sql` | 1 | 1 | 2 | Registry read policy draft. |
| `0008_notifications_shared_integration.sql` | 1 | 2 | 2 | Scoped notification access draft. |
| `0009_memory_preferences_enhancement.sql` | 1 | 1 | 2 | Owner-only policy draft. |
| `0010_extraction_candidates_provenance_review.sql` | 1 | 1 | 2 | Owner-scoped candidate provenance draft. |
| `0011_reconciliation_conflicts_review.sql` | 6 | 5 | 0 | Review explicit `REVOKE` from `anon`/`authenticated` before execution. |
| `0012_validation_confirmation_review.sql` | 5 | 4 | 0 | Review explicit `REVOKE` and owner policies before execution. |
| `0013_submission_consent_handover_review.sql` | 2 | **0** | 0 | **Default-deny:** RLS enabled, zero `CREATE POLICY` statements. Add explicit applicant read / server write policies before live rollout. |
| `0014_communication_notifications_realtime_review.sql` | 3 | **0** | 0 | **Default-deny:** RLS enabled, zero `CREATE POLICY` statements. Add explicit Realtime / applicant / staff RBAC policies before live rollout. |
| `0015_corrections_resubmission_review.sql` | 5 | **0** | 0 | **Default-deny:** RLS enabled, zero `CREATE POLICY` statements. Add explicit applicant read + working-revision / staff RBAC policies before live rollout. |

## Required Actions Before Production Go-Live

1. Execute `supabase/inspection/00_readonly_audit.sql` against staging/production Postgres with a read-only auditor role to verify actual existing grants, policies, and triggers on all 22 authoritative tables.
2. Author and review explicit least-privilege `CREATE POLICY` and `REVOKE ALL ON ... FROM PUBLIC, anon;` statements for migrations `0011`–`0015`.
3. Verify private Storage bucket RLS prevents cross-applicant object reads and enforces signed URL TTLs.
4. Keep `ENABLE_LIVE_ONBOARDING="false"` and `ENABLE_DOCUMENT_UPLOADS="false"` in production until steps 1–3 are signed off.
