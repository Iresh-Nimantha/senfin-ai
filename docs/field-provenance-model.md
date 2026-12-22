# Field Provenance Model

Implemented in `/server/reconciliation/field-provenance-service.ts`.

- Tracks `origin`, `sourceDocumentId`, `sourceDocumentType`, `sourceDocumentVersion`, `sourcePage`, `extractionMethod`, `derivationRule`, `derivedFromFieldKeys`, `referenceRegistryVersion`, `ruleVersion`, `actorRole`, `confirmedAt`, `recordedAt`, and `revision`.
- Maps origins to plain-language multilingual (`en`/`si`/`ta`) labels:
  - "Extracted from your NIC"
  - "Retrieved from your verified account"
  - "Calculated from your date of birth"
  - "Matched using bank reference data"
  - "Please confirm this information"
- Never labels unconfirmed suggestions or AI candidates as "verified".
