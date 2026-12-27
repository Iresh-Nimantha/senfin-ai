# Comprehensive document intelligence

The document dialog accepts supported slots and file formats. Use an approved supporting slot for other evidence. The browser validates signatures, reads PDF rows in layout order and runs English, Sinhala and Tamil Tesseract OCR on images, empty pages, incomplete core documents and PDFs containing embedded images. It inspects up to ten pages and rejects longer PDFs. Script detection identifies scripts present, including mixed text. It does not determine a single language for ambiguous text.

The registry in src/lib/documents/universal.ts excludes declarations and locked fields. Each page goes through type-specific parsing plus the shared label resolver. Explicit evidence can contribute across categories. Type still controls ambiguous labels, required evidence and replacement slots. A tax certificate address goes to tax_registered_address, an evidence-only key excluded from submission.

## Optional external analysis

The server requires external enablement, approval, configured credentials and a configured model. The browser requires an explicit opt-in before sending text. Local scanning remains available without it. A verified caller must match the request owner. A supplied document ID must match an active owner record and slot. Local files have no durable document ID. Server checks cannot authenticate locally supplied text against an original file.

The remote input is bounded to 4,000 characters per page. Client and server remove common transaction and third-party lines. Filtering cannot identify all unlabelled third-party content. Groq output must pass the structured parser, key mapping, quote and page checks. The server constructs registration evidence with raw and normalized values, field, page, reference, document ID where available, method, classification, format validation, conflicts and confirmation requirement. The private draft stores candidates and references, not full OCR pages.

The parser cannot guarantee extraction of every field in arbitrary layouts. New upload categories require separate approval. Unclear text, unsupported scripts and missing official English spelling need applicant review.
