# Document Extraction Schemas

Defined in `/server/extraction/schemas/document-schemas.ts` using strict Zod v4 schemas and mapped to the Phase 09 registration field registry:

| Document Type | Extracted Field Keys | Phase 09 Registry Mapping |
|---|---|---|
| `nic_front` | `fullLegalName`, `nicNumber`, `dateOfBirth`, `documentSide` | `full_legal_name`, `nic_number`, `date_of_birth`, — |
| `nic_back` | `residentialAddress`, `nicNumber`, `issueDate`, `documentSide` | `residential_address_line1`, `nic_number`, —, — |
| `bank_proof` (`bank_statement`, `bank_confirmation`) | `bankName`, `branchName`, `accountHolderName`, `accountNumber`, `accountType`, `documentDate` | `dividend_bank_name`, `dividend_bank_branch`, `full_legal_name`, `dividend_bank_account`, —, — |
| `address_proof` (`proof_of_address`, `utility_bill`) | `accountHolderOrResidentName`, `residentialAddress`, `town`, `postalCode`, `documentDate`, `issuer` | `full_legal_name`, `residential_address_line1`, `residential_city`, —, —, — |
| `tin_evidence` (pending rule approval) | `taxpayerName`, `tinNumber`, `documentDate` | `full_legal_name`, `tin_number`, — |
| `passport_bio` (when approved) | `fullLegalName`, `passportNumber`, `dateOfBirth`, `expiryDate` | `full_legal_name`, —, `date_of_birth`, — |

Not every schema field is mandatory; missing-field evaluation checks applicability against Phase 09 rules and distinguishes non-OCR applicant-entry categories (employment, income, compliance).
