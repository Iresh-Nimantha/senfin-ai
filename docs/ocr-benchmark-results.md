# Multilingual OCR Benchmark Results (Phase 18.4)

**Date:** 2026-12-22
**Engine:** Local `tesseract.js` v7 + installed `@tesseract.js-data/{eng,sin,tam}` packs (`4.0.0_best_int` / `4.0.0`), zero external AI calls.
**Inputs:** 8 synthetic PNG documents rendered programmatically via `sharp` SVG→PNG using installed system fonts (`DejaVu Sans`, `Noto Sans Sinhala`, `Noto Sans Tamil`). **Zero real applicant KYC documents used.**

## Actual Measured Results

| Test Case | Lang | Latency (ms) | Confidence | CER | WER | Critical Field Exact Match | Extracted Output (truncated) |
|---|---|---:|---:|---:|---:|:---:|---|
| `en_nic_old` | `eng` | 250 | 93.0% | `0.0000` | `0.0000` | **Yes** (`892341567V`) | `NATIONAL IDENTITY CARD NIC No: 892341567V Name: Kasun Perera` |
| `en_nic_new` | `eng` | 272 | 95.0% | `0.0000` | `0.0000` | **Yes** (`199412345678`) | `NATIONAL IDENTITY CARD NIC No: 199412345678 Name: Nimali Silva` |
| `en_bank_passbook` | `eng` | 302 | 95.0% | `0.0000` | `0.0000` | **Yes** (`000456789012`) | `BANK OF CEYLON Account Number: 000456789012 Branch: Colombo Fort` |
| `en_address_bill` | `eng` | 271 | 95.0% | `0.0000` | `0.0000` | **Yes** (`Galle Road`) | `UTILITY STATEMENT No 42 Galle Road Colombo 03 Amount Due: LKR 4500` |
| `en_blurred` (`σ=1.5`) | `eng` | 192 | 94.0% | `0.0000` | `0.0000` | **Yes** (`199412345678`) | `NIC No: 199412345678 Name: Nimali Silva` |
| `en_rotated_3deg` | `eng` | 200 | 88.0% | `0.0256` | `0.1667` | **Yes** (`199412345678`) | `NIC No: 199412345678 Name: Nimalj Silva` (1-char error `i→j`) |
| `si_clean` | `sin` | 205 | 95.0% | `0.0294` | `0.2000` | **Yes** (`හැඳුනුම්පත`) | `ජාතික හැඳුනුම්පත බැංකු ගිණුම්‌ අංකය` (1 ZWNJ diff) |
| `ta_clean` | `tam` | 159 | 95.0% | `0.0000` | `0.0000` | **Yes** (`அடையாள`) | `தேசிய அடையாள அட்டை வங்கி கணக்கு` |

## Summary Metrics

- **Cases executed:** `8` (`6` English including blur & 3° rotation, `1` Sinhala, `1` Tamil)
- **Critical field exact-match accuracy:** `8/8` (`100%`), including leading-zero preservation (`000456789012`)
- **Mean CER:** `0.0069` · **Mean WER:** `0.0458` · **Mean Latency:** `231 ms`
- **External AI extraction:** Disabled by default for real KYC until DPA approval is documented.

## Remaining Real-World Validation Gaps

- Real-world photographed NICs (glare, holograms, complex backgrounds), scanned multi-page PDFs, mixed-language documents, and severe rotation (`>10°`) have **not** been benchmarked with authorized physical sample scans.
- Background durable worker queue (BullMQ / pg-boss / Cloud Run Jobs) is not deployed in this sandbox; current job lifecycle tests cover unit/state-machine behavior in `tests/phase10.test.ts` and `tests/phase11.test.ts`.
