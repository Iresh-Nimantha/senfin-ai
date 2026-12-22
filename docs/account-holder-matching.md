# Bank Account Holder Matching

Implemented in `/server/reconciliation/account-holder-matcher.ts`.

- Compares identity document legal name against bank document account holder name.
- Detects joint/multi-party cues (`and`, `&`, `/`, `j/a`, `joint`) and flags `mismatch_review_required` with an explicit applicant notice.
- Compatible initial formats require explicit confirmation; substantial mismatches trigger `account_holder_mismatch` (`requires_staff_review`).
- Bank account numbers remain strictly strings with leading zeros preserved via Phase 11 `normalizeBankAccountNumber`.
