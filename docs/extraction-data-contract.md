# Hybrid Extraction Data Contract

See reviewed migration: [`supabase/migrations/0006_extraction_compatibility.sql`](../supabase/migrations/0006_extraction_compatibility.sql) and pure logic in [`src/lib/documents/extraction.ts`](../src/lib/documents/extraction.ts).

## Provenance & Candidate Preservation

Extends existing `senfin_documents`, `extraction_jobs`, and `senfin_extracted_fields` non-destructively so every reading preserves:

- Independent extraction method: `ocr`, `groq_vision`, `groq_text`, `native_pdf_text`, or `manual_entry`
- Original `raw_value`, `normalized_value`, and `suggested_value`
- `document_id`, `document_revision`, `page_ref`, and `evidence_ref`
- `engine_version`, `model_version`, and calibrated `confidence`
- `validation_status` (`pending`, `valid`, `invalid`, `conflict`, `needs_review`)
- `is_conflicting` and explicit `applicant_correction`

## Confirmed-Value Immutability

Both application logic (`reconcileExtractionCandidates`) and database trigger (`senfin_protect_confirmed_extracted_field`) prevent automated jobs from silently overwriting any field where `confirmed = true`. Changes require a new revision and explicit applicant re-confirmation.

## Idempotent Jobs & Document Types

- `extraction_jobs.idempotency_key` (unique partial index) uses `{documentId}:r{revision}:{method}:{engineVersion}` to ensure safe retries without duplicate rows.
- Existing `document_type` check constraints must be inspected via `00_readonly_audit.sql` before extending with approved types (such as `tin_evidence`, currently marked `pending_confirmation`).
