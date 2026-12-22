# Field Provenance Contract

Every registration field tracks both its origin and logical state inside `server/workflow/types.ts` and `server/workflow/requirement-resolver.ts`.

- **Provenance sources**: `authenticated_account`, `verified_mobile`, `nic_front`, `nic_back`, `passport_bio`, `bank_proof`, `address_proof`, `tin_evidence`, `selfie`, `broker_requested`, `deterministic_derivation`, `applicant_entered`, `authorized_staff_correction`.
- **Logical value states**: `missing`, `extracted`, `suggested`, `conflicting`, `applicant_confirmed`, `validation_failed`, `staff_reviewed`.
- Raw sensitive identity and bank account values are omitted from workflow API snapshots and conversational model contexts.
