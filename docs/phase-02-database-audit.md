# Phase 02 Database Audit

Project URL: `https://iuaezgsihmpenjtswzwa.supabase.co`

## Direct Database Access Blocker

Direct PostgreSQL/Supabase inspection credentials (`DATABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, or `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`) are **not present** in this development sandbox environment. Because live introspection could not be executed, **no claims of live verification are made** in this report.

## Prepared Read-Only Inspection Script

Execute [`supabase/inspection/00_readonly_audit.sql`](../supabase/inspection/00_readonly_audit.sql) against the project using the Supabase SQL Editor (read-only session) to verify:

1. Exact public table count (reconciling prior audit finding of ~47–48 tables)
2. Tables with `rowsecurity = false` (prior finding: 24 tables)
3. Exact `TRUNCATE`, `TRIGGER`, `REFERENCES`, and mutation grants on `anon` and `authenticated` (prior finding: `TRUNCATE` on 35 tables each)
4. Foreign keys, unique constraints, and check constraints (including `current_stage`, `status`, and `document_type`)
5. Column definitions and indexes
6. `SECURITY DEFINER` functions, `search_path` configuration, and `EXECUTE` grants
7. Triggers (including submitted-application and status-protection triggers)
8. Existing RLS policies in `public` and `storage`
9. Both private storage buckets (`cds-documents-private` and `cds-private-documents`) and object counts
10. Installed extensions (`pgvector` check)
11. `supabase_realtime` publication tables and `supabase_migrations.schema_migrations`

## Historical Findings Requiring Live Confirmation

- 47–48 public tables coexisting (authoritative + legacy)
- 24 tables without RLS
- 35 tables granting `TRUNCATE` to `anon` and `authenticated`
- No recorded Supabase migration history
- `pgvector` not yet installed
- Two private document buckets (`cds-documents-private`, `cds-private-documents`)
- Google OAuth and phone authentication identities already present
