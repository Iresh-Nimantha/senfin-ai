# Business Rule Versioning

## Version Constants
- `VALIDATION_ENGINE_VERSION`: `2026.14.1`
- `VALIDATION_RULESET_VERSION`: `2026.14.1-rules`
- `CONFIRMATION_SNAPSHOT_SCHEMA_VERSION`: `1.0.0`

Every validation run (`ValidationRunRecord`) and category confirmation snapshot records the exact ruleset version and reference data version used during evaluation.

## Lifecycle State Machine
`canTransitionRuleLifecycle(from, to)` enforces controlled rule promotion:
- `draft` → `reviewed` | `archived`
- `reviewed` → `draft` | `approved` | `archived`
- `approved` → `active` | `archived`
- `active` → `superseded` | `archived`
- `superseded` → `archived`
- `archived` → terminal (no transitions allowed)

Rules **cannot** jump directly from `draft` to `active`.

## Enforcement Guarantee
Only rules with an authoritative status (`approved_regulatory`, `approved_broker`, or `technical`) **and** `lifecycleStatus === 'active'` can produce blocking errors (`blocksCategoryConfirmation` / `blocksFinalReadiness`). Draft, proposed, or pending-approval rules are downgraded to `pending` severity and never silently block onboarding.

## Auditability
Historical runs remain immutable and are flagged `isStale: true` when newer revisions or ruleset versions supersede them, allowing staff and applicants to trace why a past result differed.
