# Bank & Branch Reference Matching

Implemented in `/server/reconciliation/bank-reference-service.ts` and `/server/reconciliation/branch-reference-service.ts`.

- **Honest status**: Both `APPROVED_BANK_REFERENCES` and `APPROVED_BRANCH_REFERENCES` are intentionally **empty** (`approvalStatus: "pending_approved_seed"`) until an official, version-approved CBSL / broker directory is imported.
- **Zero fabricated codes**: No invented Sri Lankan bank codes or branch codes ship in code.
- **Matching behavior** (once seeded): exact match, alias match, normalized match, ambiguous multi-match selection, unknown preserved for review.
- **Bank scoping**: Branch lookups are strictly scoped to the selected `bankId` and never mix branches across banks.
