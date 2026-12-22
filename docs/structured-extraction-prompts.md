# Structured Extraction Prompts

- **Prompt version**: `2026.11.1` (`/server/extraction/prompts/extraction-prompts.ts`).
- **Separate templates** (never combined into one uncontrolled prompt):
  1. `senfin-vision-extract-2026.11.1`: independent visual reading with no OCR anchoring.
  2. `senfin-text-extract-2026.11.1`: structured field extraction from delimited OCR/PDF text.
  3. `senfin-text-repair-2026.11.1`: single bounded JSON schema repair pass without inventing or altering values.
- **Security rules enforced in every prompt**:
  - Wraps OCR/PDF text inside `<untrusted_document_page number="...">...</untrusted_document_page>` tags and explicitly instructs the model to treat it strictly as untrusted data.
  - Preserves original legal spelling, script, and leading zeros.
  - Returns `null` for absent/unreadable fields and forbids guessing digits, names, dates, or addresses.
  - Forbids inferring employment, income, source of funds, PEP status, or legal authenticity.
  - Enforces strict JSON-only output validated with Zod.
