# Age Calculation Rules

Implemented in `/server/reconciliation/age-calculator.ts` with `date-validator.ts`:

- Anchored to an explicit reference instant and timezone (`Asia/Colombo` default).
- Properly handles leap-day (`Feb 29`) birthdays in non-leap years (advances age on March 1).
- Rejects future, invalid, ambiguous, and missing dates without guessing.
- Computed dynamically at reconciliation time — never persisted permanently as stale static data.
