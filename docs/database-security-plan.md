# Database Security Remediation Plan

> **Important:** No SQL or DDL changes have been executed automatically during Phase 01. All real applicant onboarding flows and sensitive document uploads remain disabled until the checklist below is reviewed, tested on a staging clone, and approved jointly with the Senfin CDS Admin Dashboard team.

## Audit Findings Summary

| Finding | Current Risk | Impact |
| --- | --- | --- |
| 47 public tables, 24 without RLS | High | Unprotected tables may allow unauthorized reads/writes via publishable keys |
| 35 tables with `TRUNCATE` grants to `anon` and `authenticated` | Critical | Destructive table clearing possible from client roles if exposed |
| Legacy and newer schema duplication | Medium | Risk of writing to stale tables or diverging from Admin Dashboard |
| Privileged RPC functions (`SECURITY DEFINER`) | High | Potential privilege escalation or cross-tenant data access if `search_path` / auth checks are missing |
| Missing Supabase migration history | Medium | Drift risk and unrepeatable rollbacks |
| `pgvector` not yet installed | Low (feature blocker) | Hybrid semantic RAG cannot be enabled until safely installed in a dedicated schema |

## Recommended Non-Destructive Remediation Sequence

### Phase A — Snapshot & Baseline (Zero App Impact)
1. Capture full logical schema dump (`pg_dump --schema-only`) and role grant snapshot.
2. Record all Admin Dashboard queries, views, and RPC dependencies before altering any grant or policy.
3. Establish baseline Supabase CLI migration tracking (`supabase migration repair` / baseline migration file) without re-running destructive SQL.

### Phase B — Revoke Excessive Grants Immediately (Staging First)
1. Revoke `TRUNCATE`, `TRIGGER`, and `REFERENCES` from `anon` and `authenticated` on all 35 affected public tables.
2. Verify Admin Dashboard service-role and authenticated workflows continue cleanly in staging.

### Phase C — Enable & Audit Row Level Security (RLS)
1. Enable RLS on all 24 unprotected tables starting with applicant PII, documents, extracted fields, messages, consents, and audit logs.
2. Enforce strict ownership predicates (`auth.uid() = user_id` or join to `onboarding_applications.user_id = auth.uid()`).
3. Restrict broker/admin table mutations to verified staff role claims.
4. Keep `senfin_audit_events` append-only for authorized actors; deny `UPDATE` and `DELETE`.

### Phase D — Privileged RPC & Storage Review
1. Audit every `SECURITY DEFINER` function: lock `SET search_path = public, pg_temp`, verify `auth.uid()` and role checks inside the function body, and revoke `EXECUTE` from `anon`.
2. Ensure Supabase Storage buckets for KYC documents are **private**, use signed short-lived URLs, enforce MIME/size allowlists, and scope object paths by `{user_id}/{application_id}/...`.

### Phase E — Schema Hygiene & `pgvector` Readiness
1. Mark legacy duplicate tables read-only or document deprecation dates after verifying zero Admin Dashboard reads.
2. Install `pgvector` in an isolated `extensions` schema once remediation signs off.
3. Only after all checks pass: configure `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `GROQ_API_KEY`, and set `ENABLE_LIVE_ONBOARDING=true` / `ENABLE_DOCUMENT_UPLOADS=true`.
