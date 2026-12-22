# Extraction Fusion Engine

Implemented in `/server/extraction/candidate-comparison.ts` and `/server/extraction/extraction-fusion.ts`.

## Dependency-Aware Comparison
- `tesseract_ocr`, `groq_text_from_ocr`, and `deterministic_from_ocr` all share `dependencyGroup: 'ocr_tesseract'`.
- `native_pdf`, `groq_text_from_pdf`, and `deterministic_from_pdf` share `dependencyGroup: 'pdf_text_layer'`.
- `groq_vision` belongs to `vision_groq`.
- `nic_derivation` belongs to `derived_nic_number`.

Dependent passes derived from the same OCR text are **never** double-counted as independent agreement.

## Result States
- `consistent`: Valid normalized agreement across `>= 2` independent evidence groups.
- `single_source`: Only one independent evidence group supplied a valid value (even if derived passes agreed).
- `conflicting`: Differing normalized values across candidates; `suggestedValue` is set to `null` until applicant chooses explicitly.
- `unreadable`: Sources reported unreadable with no extracted text.
- `invalid`: Value failed deterministic format validation; raw candidate preserved for review.
- `requires_review`: Ambiguous value (e.g. `03/07/1992`).
- `missing`: Absent from document.
- `locked_confirmed`: Existing applicant-confirmed value protected against overwrite.

`canAutoConfirm` is strictly `false` for all states.
