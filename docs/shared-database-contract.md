# Shared Database Contract

Project URL: `https://iuaezgsihmpenjtswzwa.supabase.co`

Shared with the **Senfin CDS Admin Dashboard**. No destructive migrations, renames, drops, or duplicate tables are allowed.

## Authoritative Tables (22)

1. Applicant & Application Core: `profiles`, `onboarding_applications`, `application_details`
2. Documents & Extraction: `senfin_documents`, `senfin_extracted_fields`, `extraction_jobs`
3. Conversation: `assistant_messages`
4. Confirmations, Compliance & Audit: `category_confirmations`, `compliance_answers`, `senfin_consents`, `senfin_audit_events`
5. Broker & Staff Coordination: `broker_companies`, `broker_branches`, `investment_advisers`, `broker_application_assignments`, `broker_messages`, `broker_decision_requests`
6. Admin RBAC: `admin_profiles`, `admin_roles`, `admin_permissions`, `admin_user_roles`, `admin_role_permissions`

## Deterministic 5-Stage UI → 3-Stage DB Mapping

| UI Stage # | Visible Label | Authoritative DB `current_stage` |
| --- | --- | --- |
| 1 | Verify | `verify` |
| 2 | Upload | `verify` |
| 3 | Analyze | `complete` |
| 4 | Complete | `complete` |
| 5 | Review and submit | `review` |

Unsupported database stage values are rejected by Zod validation (`dbStageSchema`) and server repositories.

## Preserved Application Statuses (8)

- Applicant-editable: `draft`, `in_progress`, `ready_for_review`
- Protected / locked from applicant edits: `submitted`, `under_review`, `approved`, `rejected`, `withdrawn`

## Non-Negotiable Safety Invariants

- Optimistic concurrency checks `application_details.revision` before any patch.
- AI agents never bypass `category_confirmations`, `compliance_answers`, `senfin_consents`, or broker decisions.
- No independent admin authentication system is created; RBAC relies exclusively on `admin_*` tables.
