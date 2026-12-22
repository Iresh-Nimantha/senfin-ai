# NIC Derivation Rules

Implemented in `/server/reconciliation/nic-derivation-service.ts`, reusing Phase 11's `parseSriLankanNic` (`2026.12.1-lk-nic`):

- Supports old 9-digit + `V`/`X` and new 12-digit formats preserving leading zeros (e.g., `001234567V`).
- Keeps `derivedDateOfBirth` strictly separate from `visibleDateOfBirth`.
- Compares visible vs derived DOB and emits a blocking `nic_derived_dob_mismatch` conflict when they differ.
- Never invents an official NIC checksum algorithm and never infers unrelated sensitive attributes (gender, nationality, ethnicity, marital status).
