# Conflict Taxonomy

Implemented in `/server/reconciliation/conflict-detector.ts`.

- **12 conflict types**: `name_mismatch`, `initials_mismatch`, `nic_number_mismatch`, `date_of_birth_mismatch`, `nic_derived_dob_mismatch`, `address_mismatch`, `bank_account_mismatch`, `bank_branch_mismatch`, `account_holder_mismatch`, `tin_mismatch`, `confirmed_value_vs_new_document`, `source_reliability_conflict`.
- **4 deterministic severity levels**: `informational`, `warning`, `blocking`, `requires_staff_review`.
- **Privacy safeguard**: `maskedCandidates` masks sensitive identifiers (NIC, bank account, TIN, phone, DOB), and `safeMetadata` holds strictly non-sensitive counts/flags/rule versions.
