# Validation Severity Policy

## Severity Levels & Precedence
Implemented in `server/validation/validation-severity-policy.ts`:
1. `system_unavailable` (highest precedence for fail-safe gating)
2. `requires_staff_review`
3. `blocking`
4. `warning`
5. `pending`
6. `informational`

## Authority & Lifecycle Gate
`isAuthoritativeEnforceableRule(authority, lifecycleStatus)` returns `true` **only** when:
- `authority` is `approved_regulatory`, `approved_broker`, or `technical`, **and**
- `lifecycleStatus === 'active'`.

`resolveEffectiveSeverity()` applies this gate to every rule outcome:
- Non-authoritative or non-active rules with a `failed` outcome are downgraded to `severity: 'pending'`, with `blocksCategoryConfirmation: false` and `blocksFinalReadiness: false`.
- `status: 'unavailable'` always maps to `severity: 'system_unavailable'` and blocks confirmation/readiness so outages never masquerade as success.
- `status: 'requires_review'` maps to `severity: 'requires_staff_review'`, escalating to manual broker/compliance review rather than letting applicants self-override.
- `status: 'warning'` advises applicants without blocking confirmation unless explicitly escalated by an active rule.
