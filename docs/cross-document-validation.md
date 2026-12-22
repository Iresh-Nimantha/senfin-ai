# Cross-Document Validation

Implemented in `server/validation/cross-document-validator.ts` and `server/validation/document-requirement-validator.ts`.

## Implemented Checks
- **NIC Front/Back Pairing**: Detects when only one side of an NIC is uploaded or active.
- **Name Alignment**: Compares applicant-confirmed legal name against extracted document names while recognizing Sri Lankan initials/word-order variations conservatively (conflicts surface for review rather than auto-overwriting).
- **Address Alignment**: Flags meaningful differences between residential address and address-proof document extracts.
- **Bank Account Holder Alignment**: Surfaces mismatches or potential joint-account indicators for compliance review.
- **Required Document Presence & Quality**: Evaluates active (non-replaced) document records for missing required types and unreadable/blurry `qualityVerdict` values, recommending `replace_document` actions when needed.
- **Background Extraction Gate (`validateExtractionProcessingState`)**: When any extraction job is `queued` or `processing` (`extractionJobsPendingCount > 0`), returns `DOCUMENT_EXTRACTION_IN_PROGRESS`, moving readiness to `processing` so incomplete OCR never falsely passes.

## Limitation
Document extraction checks run against repository records supplied in `ValidationContext`. Live Supabase Storage and production OCR worker queues are not connected in this sandbox.
