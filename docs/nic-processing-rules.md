# Sri Lankan NIC Processing Rules

- **Rule version**: `lk-nic-v2026.1` (`/server/extraction/field-normalizer.ts`, `parseSriLankanNic`).
- **Supported formats**:
  - Old format: `9 digits + V/X` (e.g. `921234567V`, leading zeros preserved like `001234567V`).
  - New format: `12 digits` (e.g. `199212304567`).
- **Date of birth derivation**:
  - Encoded day-of-year uses Sri Lanka's standard 366-day encoding table (day `> 500` subtracts `500`).
  - Non-leap year Feb 29 emits an explicit verification warning.
  - Invalid year or day-of-year fails validation.
- **Separation of derived vs visible DOB**:
  - Derived DOB is emitted as a separate candidate (`sourceMethod: 'nic_derivation'`, `dependencyGroup: 'derived_nic_number'`) linked via `derivedFromCandidateId` to the NIC candidate.
  - Compared against visible `dateOfBirth` during fusion and cross-document prep.
- **Explicit prohibitions**:
  - No invented official NIC checksum algorithm.
  - No claim of legal identity authenticity from structural format validity.
  - Encoded day-of-year offset is never used to infer unrelated compliance attributes.
