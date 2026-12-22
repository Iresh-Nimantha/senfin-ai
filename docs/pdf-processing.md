# PDF Processing (Phase 10)

Implemented in `/server/documents/pdf-processor.ts` using `pdfjs-dist/legacy/build/pdf.mjs` with safe Node configuration (`isEvalSupported: false`, `useSystemFonts: false`, `disableFontFace: true`, `stopAtErrors: true`).

- Inspects page count (enforcing `MAX_PDF_PAGES = 20`).
- Detects native selectable text vs. scanned-image pages (`< 25` chars).
- Rejects password-protected PDFs safely without attempting password bypass.
- Rejects corrupted PDFs and active JavaScript / `/Launch` markers.
- Warns about `/EmbeddedFile` attachments without executing them.
- Native PDF text availability prepares Phase 11 extraction boundaries without claiming complete field extraction.
