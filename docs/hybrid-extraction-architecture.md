# Hybrid Extraction Architecture

## Runtime Stack Adaptation
Implemented on the existing **Vite + React 19 + TypeScript + Express (`server.ts`)** runtime in this repository. All heavyweight OCR, PDF parsing, and Sharp image processing modules run in the **Node.js server runtime** under `/server/extraction/`, exposed through `/server/routes/phase11-routes.ts`.

## Pipeline Flow (19 Steps)
1. Authenticate caller or verify HMAC-SHA256 job signature.
2. Verify document eligibility and active version.
3. Download private original object from `cds-private-documents`.
4. Validate binary magic bytes and metadata.
5. Resolve logical document classification.
6. Generate non-destructive Sharp image derivatives (`oriented_color`, `grayscale_normalized`, optional `high_contrast_threshold`).
7. Extract embedded native PDF text first (PDF.js) to avoid unnecessary OCR on digital PDFs.
8. Run multilingual Tesseract.js OCR (`eng`, `sin`, `tam`) on image documents or scanned PDF pages.
9. Run strictly **independent** Groq Vision extraction in parallel (receives zero OCR text) when explicitly approved.
10. Run structured text extraction from OCR or native PDF text (Groq JSON mode when approved; deterministic label fallback otherwise).
11. Validate output schemas with Zod (bounded 1-pass repair for malformed model output).
12. Normalize values deterministically and derive Sri Lankan NIC DOB separately from visible DOB.
13. Compare candidates while grouping dependent sources so OCR and LLM-from-OCR never double-count.
14. Validate evidence region geometry and supporting text presence.
15. Identify conflicts, missing fields, unreadable fields, and non-OCR applicant-entry fields.
16. Persist candidates and suggestions without overwriting applicant-confirmed values.
17. Update `extraction_jobs` status and audit trail.
18. Recalculate workflow readiness and next action.
19. Expose protected review state to `ExtractionProgressCard`, `ExtractedFieldsForm`, and `EvidenceViewerModal`.

## Module Map (`/server/extraction/`)
- `types.ts`, `schemas/document-schemas.ts`, `prompts/extraction-prompts.ts`, `document-extractors/registry.ts`
- `extraction-policy.ts`, `document-preprocessor.ts`, `pdf-text-extractor.ts`
- `ocr-provider.ts`, `tesseract-provider.ts`, `vision-provider.ts`, `groq-vision-provider.ts`, `structured-text-extractor.ts`
- `field-normalizer.ts`, `evidence-validator.ts`, `confidence-policy.ts`, `candidate-comparison.ts`, `extraction-fusion.ts`, `extraction-result-validator.ts`
- `cross-document-prep.ts`, `extraction-repository.ts`, `extraction-job-service.ts`, `extraction-orchestrator.ts`, `evaluation.ts`
