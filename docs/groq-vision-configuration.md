# Groq Vision Configuration

- **Environment variables**:
  - `GROQ_API_KEY`: server-only key (never exposed to browser).
  - `GROQ_MODEL` / `GROQ_EXTRACTION_MODEL`: model for structured text extraction.
  - `GROQ_VISION_MODEL`: approved vision-capable model verified dynamically against `GET https://api.groq.com/openai/v1/models`. No retired model identifiers are hardcoded.
  - `DOCUMENT_EXTERNAL_AI_ENABLED`: must be `'true'` to send extracted document text to Groq.
  - `GROQ_VISION_APPROVED`: must ALSO be `'true'` to send document images to Groq Vision.
- **Independence rule**: Groq Vision runs **without** prior OCR output so visual reading never anchors on OCR errors.
- **Current runtime status**:
  - `visionCapabilityStatus`: `disabled_policy` (external image Vision stays fail-closed until `GROQ_VISION_APPROVED=true`, `DOCUMENT_EXTERNAL_AI_ENABLED=true`, and a verified `GROQ_VISION_MODEL` are configured).
  - When unavailable or disabled, the pipeline preserves local Tesseract.js OCR and native PDF extraction honestly.
