# Field Provenance

Every fused field carries a `FieldProvenanceRecord` linking the suggested value back to:
- `documentId` and `documentVersion` (verified by `validateExtractionResultIntegrity`).
- `pageNumber` and `sourceText`.
- `sourceRegion` (validated geometrically by `sanitizeEvidenceRegion`; out-of-bounds or inverted boxes are discarded as `null` rather than inventing coordinates).
- `extractionMethod`, `engineOrModel`, `extractedAt`, `transformations`, and `selectionReason`.

Access is restricted to the owning applicant via `GET /api/extracted-fields/:id/evidence` with `Cache-Control: private, no-store, max-age=0`. Signed preview URLs are never persisted in conversation history or AI memory.
