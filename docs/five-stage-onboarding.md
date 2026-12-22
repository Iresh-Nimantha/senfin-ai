# Five-Stage Applicant Onboarding Mapping

| UI Order | UI Stage ID | Applicant-Facing Title | Mapped DB Stage | Primary Capabilities |
|---|---|---|---|---|
| 1 | `identity_contact` | Authentication and contact verification | `verify` | Google OAuth (L1), SMS OTP (L2), idempotent draft init |
| 2 | `document_collection` | Required document collection | `verify` | Conditional document checklist; uploads gated pending Phase 10 |
| 3 | `extraction_comparison` | Intelligent document extraction and analysis | `complete` | Real `extraction_jobs` status; OCR/vision gated pending Phase 11 |
| 4 | `missing_info_validation` | Missing information, validation and category confirmation | `complete` | Missing fields, conflicts, SHA-256 category confirmation; adaptive forms gated pending Phase 12 |
| 5 | `review_consent_submission` | Final review, consent and submission | `review` | Readiness evaluation & disclosure; legal consent/submission gated pending Phase 15 |

Stage transitions are resolved deterministically from authoritative backend state (`server/workflow/stage-mapper.ts`). Localized labels are provided in English, Sinhala, and Tamil via `src/lib/i18n/dictionaries.ts`.
