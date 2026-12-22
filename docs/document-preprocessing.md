# Document Preprocessing (Phase 10)

Implemented in `/server/documents/preprocessor.ts` (`PREPROCESSING_VERSION = '2026.10.1'`).

Non-destructive Sharp derivatives stored under `processed/`:
1. `orientation_corrected` (`oriented.jpg`): EXIF auto-rotated, resized inside `2400px`, metadata stripped.
2. `grayscale_enhanced` (`ocr_gray.png`): grayscale, normalized contrast, mild median denoise for Phase 11 OCR readiness, metadata stripped.
3. `thumbnail` (`thumb.webp`): bounded `420px` preview thumbnail, metadata stripped.

Original uploaded files are preserved untouched. Generative AI is never used to reconstruct identity text.
