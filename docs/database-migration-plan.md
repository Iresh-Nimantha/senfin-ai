# Database Migration Plan

All migration files under `supabase/migrations/` are **ordered review drafts**. None have been executed against the shared production Supabase database.

| Order | File | Purpose | Destructive? |
| --- | --- | --- | --- |
| 0 | `supabase/inspection/00_readonly_audit.sql` | Read-only catalog, grants, RLS, trigger, storage, and extension audit | No (SELECT only) |
| 1 | `0001_baseline_preconditions.sql` | Verify presence of all 22 authoritative tables | No |
| 2 | `0002_security_remediation_review.sql` | Revoke `TRUNCATE`/anon mutations, enable RLS, add `senfin_is_active_staff()` | Review carefully on staging |
| 3 | `0003_auth_profile_compatibility.sql` | Additive separated identity/phone columns + protection trigger on `profiles` | No (additive) |
| 4 | `0004_conversation_and_memory.sql` | Create `senfin_conversations`, `senfin_conversation_summaries`, `senfin_memory_items` | No (additive) |
| 5 | `0005_knowledge_base_pgvector.sql` | Enable `extensions.vector`, create knowledge tables + `match_published_knowledge` RPC | No (additive) |
| 6 | `0006_extraction_compatibility.sql` | Additive extraction provenance, idempotency index, confirmed-field trigger | No (additive) |
| 7 | `0007_registration_field_registry.sql` | Create versioned EN/SI/TA `registration_field_registry` | No (additive) |
| 8 | `0008_notifications_shared_integration.sql` | Create user-scoped `senfin_notifications` with read receipts | No (additive) |

## Execution & Recovery Procedure

1. Take a full `pg_dump --schema-only` and data backup snapshot of the shared Supabase database.
2. Run `00_readonly_audit.sql` and compare live column names/constraints against migrations `0001`–`0008`.
3. Provision an isolated staging clone and apply `0001` through `0008` sequentially.
4. Execute synthetic Applicant A / Applicant B / Guest / Staff integration checks covering both the Senfin AI Assistant and the Senfin CDS Admin Dashboard.
5. Verify rollback paths (re-run `supabase db dump` diff; keep additive columns nullable so rollback requires zero data loss).
6. Only after formal sign-off, apply approved migrations to production and record them in `supabase_migrations.schema_migrations`.
