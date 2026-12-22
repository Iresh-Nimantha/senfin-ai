# Extraction Evaluation Dataset

Synthetic fixtures are generated deterministically at test/benchmark time in `/server/extraction/evaluation.ts` — kept completely separate from production records and containing zero real applicant data.

## Fixtures Exercised
1. **English NIC front (clear)**: `Noto Sans` 34–36px synthetic card with full name, 12-digit NIC (`199212304567`), and ISO DOB (`1992-05-02`).
2. **English bank confirmation (clear)**: `Sample Commercial Bank`, account `000451238901` (leading zeros).
3. **English blurry NIC**: Gaussian blur (`sigma: 1.8`).
4. **English rotated NIC**: 90-degree rotation.
5. **Sinhala identity card**: `Noto Sans Sinhala` (`ජාතික හැඳුනුම්පත`, `නම: නිමල් පෙරේරා`).
6. **Tamil identity card**: `Noto Sans Tamil` (`தேசிய அடையாள அட்டை`, `பெயர்: கமல்`).
7. **Mixed-language card (`eng+sin`)**: Old NIC format `921234567V` paired with Sinhala name label.
8. **Native-text bank PDF**: Pure-JS generated PDF with embedded text and leading-zero account number (`000451238901`).
9. **Mixed PDF**: Page 1 native text + Page 2 empty scanned-style page.
10. **Scanned-only & corrupted PDFs**: Minimal/malformed PDF inputs.

## Remaining Labeled Dataset Gaps
Real photographed Sri Lankan documents (low-light phone photos, glare, holographic NIC overlays, old laminated cards, handwritten passbooks) require an approved anonymized evaluation set outside this container before calibrating automated confidence thresholds.
