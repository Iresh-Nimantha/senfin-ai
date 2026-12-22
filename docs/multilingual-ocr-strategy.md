# Multilingual OCR Strategy

- **Languages supported**: English (`eng`), Sinhala (`sin`), Tamil (`tam`), and mixed combinations (e.g. `eng+sin`, `eng+sin+tam`).
- **Document-specific selection**:
  - `nic_front` / `nic_back`: defaults to `eng+sin+tam` (`sparse_text` PSM).
  - `bank_proof`, `address_proof`, `tin_evidence`, `passport_bio`: defaults to `eng` (`auto` or `sparse_text` PSM).
- **Observed Unicode behavior (real benchmark findings)**:
  - Tesseract Sinhala and Tamil traineddata emit occasional Zero-Width Non-Joiner (`U+200C`) characters next to conjuncts/virama marks, raising WER compared to visual reading (`sin_card` CER `0.0303` / WER `0.2000`; `tam_card` CER `0.0667` / WER `0.4000`).
  - Downstream fuzzy comparisons for Phase 12 should normalize `U+200C` only for comparison while always preserving raw extracted legal spelling.
- **Handwriting limitation**: Handwritten forms are **not** claimed as supported until labeled handwriting benchmarks are executed.
- **Legal spelling**: Original script names and spelling are preserved verbatim; names are never transliterated or reordered automatically.
