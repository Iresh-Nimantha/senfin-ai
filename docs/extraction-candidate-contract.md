# Extraction Candidate Contract

Implemented in `/server/extraction/types.ts` (`ExtractionCandidate`) and mirrored in review-only draft migration `/supabase/migrations/0010_extraction_candidates_provenance_review.sql`.

- **Identifiers**: `candidateId`, `documentId`, `documentVersion`, `applicationId`, `extractionJobId`.
- **Values**: `fieldKey`, `rawValue`, `normalizedValue` (string-preserved leading zeros).
- **Source & dependency tracking**:
  - `sourceMethod`: `native_pdf`, `tesseract_ocr`, `groq_vision`, `groq_text_from_ocr`, `groq_text_from_pdf`, `deterministic_from_ocr`, `deterministic_from_pdf`, `nic_derivation`.
  - `dependencyGroup`: `pdf_text_layer`, `ocr_tesseract`, `vision_groq`, `derived_nic_number`.
  - `derivedFromCandidateId`: explicit lineage link (e.g. derived NIC DOB links back to the NIC candidate).
- **Evidence**: `sourcePage`, `sourceRegion` (validated pixel/PDF box or `null`), `supportingText`.
- **Metadata**: `engineIdentifier`, `modelIdentifier`, `promptVersion`, `preprocessingVersion`, `reportedConfidence`, `confidenceType`, `validationStatus`, `uncertaintyReasons`, `createdAt`.
