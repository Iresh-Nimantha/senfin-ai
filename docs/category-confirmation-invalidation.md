# Category Confirmation Invalidation

Implemented in `/server/reconciliation/confirmation-invalidation.ts`.

- Computes deterministic SHA-256 snapshot hashes per category over sorted `(fieldKey, value, origin)` tuples.
- When a field changes materially, **only** the affected category's confirmation is flagged as invalidated (`invalidated: true`, listing `changedMaterialFields`).
- Unrelated categories with matching snapshot hashes remain valid.
- Confirmation history is preserved verbatim for auditability.
