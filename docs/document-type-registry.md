# Document Type Registry (Phase 10)

Integrates directly with the Phase 09 document requirements registry while separating **logical classification** from the **production database `document_type` constraint**.

## Approved Production `document_type` Values

- `nic_front` (10 MiB; JPEG/PNG/WebP/PDF)
- `nic_back` (10 MiB; JPEG/PNG/WebP/PDF)
- `bank_proof` (10 MiB; JPEG/PNG/WebP/PDF; aliases: `bank_passbook`, `bank_statement`, `bank_confirmation_letter`)
- `address_proof` (10 MiB; JPEG/PNG/WebP/PDF; conditional)
- `selfie` (5 MiB; JPEG/PNG/WebP images only; conditional)
- `broker_requested` (10 MiB; JPEG/PNG/WebP/PDF; conditional)

## Separated Logical / Future Categories

`tin_proof`, `passport`, `driving_license`, and `other_identity_proof` are recognized as logical classification hints only and return `mappedDbDocumentType: null` + `requiresUserConfirmation: true` until approved schema and business-rule extensions are ratified.
