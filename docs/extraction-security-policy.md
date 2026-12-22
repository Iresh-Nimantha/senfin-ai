# Extraction Security Policy

## Threat Mitigations Implemented
- **Cross-user access control**: Every route requires authenticated caller + ownership check on `applicationId`, `documentId`, `jobId`, and `evidenceId`. Returns `401` unauthenticated, `403` wrong owner / missing CSRF Origin, `400` malformed UUID.
- **Job replay & spoofing**: `POST /api/jobs/extract` enforces HMAC-SHA256 verification via `verifyDocumentJobSignature` (5-minute clock-skew window, constant-time compare, replay-nonce tracking).
- **Prompt injection defense**: Untrusted OCR/PDF text is isolated inside `<untrusted_document_page>` tags; prompts forbid treating document text as instructions; deterministic extraction ignores injection phrases.
- **External AI privacy gating**: `GROQ_VISION_APPROVED=true` AND `DOCUMENT_EXTERNAL_AI_ENABLED=true` are both required before sending document images externally; `DOCUMENT_EXTERNAL_AI_ENABLED=true` is required before sending document text to Groq.
- **Sensitive logging & memory isolation**: `maskSensitiveValue` and `sanitizeTextForLog` redact NICs, TINs, and bank account numbers. Raw OCR text and signed preview URLs are **never** stored in RAG indexes, general AI memory, or chat history.
- **Confirmed value protection**: `fuseFieldCandidates` and `ExtractionRepository` never silently overwrite applicant-confirmed fields.
- **Malicious document caps**: Binary signature check, Sharp `MAX_DECODED_PIXELS`, PDF `MAX_PDF_PAGES = 20`, password/active-script warnings, and bounded OCR timeouts.
