# Document Classification (Phase 10)

Implemented in `/server/documents/classifier.ts` (`CLASSIFICATION_VERSION = '2026.10.1'`).

## Modes

1. **Local Deterministic Classifier (default)**: Evaluates selected document type, filename hints, aspect ratio, page count, and quality context. Flags `ambiguous` (bank sub-types), `mismatch` (selected type differs from hints), and unapproved future types (`tin_proof`, `passport`, `driving_license`) with `requiresUserConfirmation: true`.
2. **Optional Groq Vision Classifier**: Strictly disabled unless `GROQ_VISION_APPROVED=true` AND an approved vision-capable `GROQ_VISION_MODEL` is configured. Outputs are validated with `groqVisionClassificationOutputSchema`. In-document text is treated as untrusted data, and the model never declares legal authenticity.

Confirmed classifications preserve the original `candidateDocumentType` for authorized staff review.
