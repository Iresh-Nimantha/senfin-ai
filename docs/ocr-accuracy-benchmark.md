# Browser OCR benchmark

Run `node --require tsx/cjs tests/phase21-ocr.cjs` with Playwright available, Edge installed and Vite on localhost port 3000. The test creates labeled canvas fixtures and a native PDF and JPEG-backed PDF. It uses the actual browser scanner with the same-origin Tesseract assets. Generated images and transcripts are not retained. No remote applicant document processing occurs.

Fixture | Exact fields | Character edits / reference | Time in ms | Missed fields
---|---:|---:|---:|---
new | 3/3 | 0/36 | 1885 | None
old | 3/3 | 0/34 | 1267 | None
sinhala | 2/3 | 1/33 | 1620 | full_legal_name
tamil | 2/3 | 11/33 | 1652 | full_legal_name
blur | 1/3 | 24/36 | 1934 | full_legal_name, date_of_birth
rotated | 3/3 | 0/36 | 3801 | None
dark | 3/3 | 0/36 | 1367 | None
crop | 0/3 | 34/36 | 978 | full_legal_name, nic_number, date_of_birth
passbook | 4/4 | 0/43 | 2184 | None
nativePDF | 4/4 | 0/43 | 339 | None
scannedPDF | 4/4 | 0/43 | 1949 | None
recovery | 3/3 | 0/36 | 1662 | None

The final run matched 32/39 labeled field instances (82.1%). Character error rate on field strings was 70/445 (15.7%), including the full length of missing values. This is a UTF-16 edit-distance measure on normalized field values, not page transcription accuracy. Mean time was 1.72 seconds per fixture. All returned candidates had source and page in this run. The last clean card is a recovery repeat, not an independent design. Field conflicts are tested separately in the component suite.

The initial rotated case was 0/3. Retrying sideways portrait images with no recognized fields raised that case to 3/3. Cropping, blur and multilingual name recognition remain material limitations. Require visual comparison and retake poor originals. This small synthetic set cannot certify a 99% critical-field target. No approved representative benchmark was available.
