# Confirmation Invalidation Policy

Implemented in `server/confirmation/confirmation-invalidation.ts`.

## Targeted Hash-Comparison Invalidation
`reconcileConfirmationInvalidations(context)` checks every previously confirmed category against its freshly computed canonical SHA-256 snapshot hash:
- **Hash Matches**: Confirmation stays `'confirmed'` and untouched — even if `applicationRevision` bumped due to an edit in another category.
- **Hash Differs**: Only that specific category transitions to `'invalidated'` with a recorded `invalidationReason` and timestamp. History is preserved rather than deleted.
- **Unrelated Categories**: Always remain confirmed.

## Example
1. Applicant confirms `personal` and `bank`.
2. Application revision increments with zero content changes → **both** stay confirmed.
3. Applicant updates `dividend_bank_account` from `"00123456"` to `"00999999"` → **only `bank`** invalidates; **`personal`** remains confirmed.

## UI Behavior
In `ReadinessDialog.tsx`, editing any field immediately clears that category's confirmation checkbox, invalidates only that category once its hash diverges, and displays `"Confirmation invalidated — value changed"` until the applicant explicitly reviews and re-confirms it.
