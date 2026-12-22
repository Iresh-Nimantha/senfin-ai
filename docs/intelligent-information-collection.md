# Intelligent Information Collection (Phase 19)

Phase 19 reduces manual typing using two deterministic, zero-fabrication helpers while strictly preserving regulatory boundaries.

## 1. Deterministic Sri Lankan NIC Decoder (`server/identity/nic-decoder.ts`)
- Parses **old (`9 digits + V/X`)** and **new (`12 digits`)** Sri Lankan NIC formats.
- Applies the official Department of Registration of Persons 366-day encoding table (February always counted as 29 days, `+500` offset for female encoding) and validates real Gregorian leap-year dates (rejects non-leap Feb 29).
- Computes completed age relative to `referenceDate` and flags under-18 applicants (`isAdult18Plus: false`).
- Cross-checks encoded DOB against an extracted or applicant-supplied DOB (`matches`, `mismatch`, or `missing`).
- **Compliance boundary**: Every successful result carries `verificationStatus: 'encoded_not_verified'`. Encoded NIC parsing NEVER proves identity authenticity and NEVER derives occupation, income, address, tax status, or TIN.

## 2. Natural-Language Profile Interpreter (`server/onboarding/conversational-extractor.ts`)
- Extracts explicit, low-risk candidate facts stated naturally during conversation:
  - `occupation`
  - `employmentSector`
  - `currentTown`
  - `sourceOfFunds`
  - `investmentObjective`
- Classifies every extracted fact under the **8 authoritative states**: `verified`, `extracted`, `derived`, `suggested`, `applicant_confirmed`, `missing`, `conflicting`, `requires_staff_review`.
- Conversational candidates are always returned as `state: 'suggested'` with `requiresConfirmation: true` — never `applicant_confirmed` or `verified`.
- **Restricted Declarations (Never Inferred)**:
  - `pepStatus`
  - `fatcaStatus`
  - `taxResidency`
  - `tin`
  - `monthlyIncome`
  - `legalConsent`
  - Always returned in `restrictedNeverInferred` with `requiresExplicitDeclaration: true`. Mentions set `mentionedRestrictedDeclaration: true` without auto-populating values.
- Filters out generic stopwords (e.g., `"beginner"`, `"Sri Lanka"`) so false candidates are not suggested.
