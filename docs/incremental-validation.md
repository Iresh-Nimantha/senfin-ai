# Incremental Validation

Implemented in `server/validation/incremental-validation.ts`.

## Workflow
When a single field edit or document upload occurs, `runIncrementalValidation()` avoids unnecessarily re-running unrelated rules:
1. Computes `impactedRuleIds` via `resolveImpactedRuleIds()` using the dependency graph.
2. Executes only those impacted rules against the current `ValidationContext`.
3. Marks prior conflicting results stale and merges newly evaluated outcomes into the owner-scoped result repository (`server/validation/validation-result-repository.ts`).
4. Preserves unaffected rule results from prior runs when their inputs, ruleset version, and reference data version remain unchanged.

## Example
Editing `dividend_bank_account` re-evaluates `VAL_BANK_ACCOUNT_IDENTIFIER` and downstream `VAL_CONFIRM_INTEGRITY`, while leaving unrelated checks such as `VAL_CONTACT_EMAIL` untouched.

## Full Revalidation
Manual revalidation (`POST /api/applications/:id/validate` with `scope: 'manual_revalidation'`) or ruleset version upgrades execute a full application sweep.
