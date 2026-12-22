# Registration Field Registry (`2026.09.1`)

Extends `src/lib/onboarding/field-registry.ts` inside `server/workflow/field-registry.ts` without duplicating definitions.

- Multilingual labels (`en`, `si`, `ta`), data types, sensitivity classifications, accepted evidence sources, explicit confirmation requirement (`allowAutoConfirm: false`), and display ordering.
- Unconfirmed fields (e.g. `tin_number`) and conditional broker branch selection (`preferred_broker_branch`) are marked `pending_rule_approval` so they are never falsely enforced as mandatory production blockers.
- `canSuggestDerivedDefault()` explicitly blocks inventing financial, employment, tax, compliance, consent, or bank account numbers.
