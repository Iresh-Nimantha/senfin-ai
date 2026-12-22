# Document Upload Architecture (Phase 10)

The Phase 10 document collection pipeline runs on the existing Vite + React 19 + TypeScript + Express (`server.ts`) stack with Node.js-compatible document processing libraries (`sharp`, `pdfjs-dist`).

## End-to-End Flow

1. Applicant opens the contextual `DocumentCollectionDialog` from the chat composer attachment button.
2. Client performs non-authoritative preliminary checks (`src/lib/documents/client-validator.ts`) and creates an independent per-file upload queue (`react-dropzone` + `CameraCaptureModal`).
3. Server issues a short-lived signed upload intent (`POST /api/documents/upload-intent`) strictly after verifying auth, mobile OTP verification, application ownership, editable status, and `ENABLE_DOCUMENT_UPLOADS=true`.
4. Client uploads directly to private Supabase Storage (`cds-private-documents`) using XHR so progress reflects actual transferred bytes, with bounded concurrency (`2`).
5. Server verifies actual uploaded bytes (`POST /api/documents/complete-upload`), checks magic-byte signatures, decodes images safely with Sharp or inspects PDFs with `pdfjs-dist`, computes SHA-256 checksums, detects app-scoped duplicates, measures quality indicators, classifies documents locally (or via strictly privacy-gated Groq Vision), emits non-destructive derivatives, reserves at most one `extraction_jobs` row, and records sanitized audit events.

## Hard Boundaries

- Client validation is UX guidance only; all security decisions happen server-side.
- Direct Supabase RLS/storage audit is not connected in this container; unverified real uploads remain fail-closed.
- Phase 11 hybrid OCR/AI extraction is not enabled (`extractionPipelineEnabled: false`).
