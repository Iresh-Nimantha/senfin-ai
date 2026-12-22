# PDF Text Extraction

- **Implementation**: `/server/extraction/pdf-text-extractor.ts` using `pdfjs-dist/legacy/build/pdf.mjs` with `useSystemFonts: false`, `disableFontFace: true`, and `stopAtErrors: true`.
- **Reading order**: Text items are grouped into horizontal rows using an average-height Y tolerance, sorted top-to-bottom (descending PDF Y) then left-to-right (ascending X). Heading hints flag rows taller than `1.2x` average height.
- **Page classification**:
  - `native_pdf`: Every page yields `>= 25` non-whitespace embedded characters. OCR is skipped to save latency and compute.
  - `scanned_pdf`: All pages yield `< 25` embedded characters.
  - `mixed_pdf`: Per-page routing uses native text on readable pages and flags scanned pages for OCR rasterization.
- **Safety**:
  - Active/embedded content warnings (`/EmbeddedFile`, `/JavaScript`, `/JS`, `/Launch`).
  - Password-protected PDFs fail closed (`PASSWORD_PROTECTED_PDF`, non-retryable); passwords are never bypassed.
  - Corrupted PDFs fail closed (`CORRUPTED_FILE`, non-retryable).
  - Enforces `MAX_PDF_PAGES = 20`.
- **Current rasterization note**: In this headless Node environment without a native PDF-to-bitmap renderer binary, scanned PDF pages return explicit warnings unless pre-rendered page buffers are supplied by a worker.
