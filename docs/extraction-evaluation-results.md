# Extraction Evaluation Results

Measured by executing real **Tesseract.js v7.0.0** (offline `@tesseract.js-data/{eng,sin,tam}` v1.0.0) and **PDF.js** against synthetic fixtures on this container. No numbers are simulated or extrapolated.

## Real Multilingual Tesseract.js Benchmark

| Fixture | Languages | Latency (ms) | Engine Score | CER | WER | Words | Sample Output |
|---|---|---:|---:|---:|---:|---:|---|
| `eng_nic_clear` | `eng` | 2283 (cold) | 95 | 0.0000 | 0.0000 | 14 | `NATIONAL IDENTITY CARD Full Name: Nimal Perera NIC Number: 199212304567` |
| `eng_bank_clear` | `eng` | 618 | 95 | 0.0000 | 0.0000 | 11 | `BANK ACCOUNT CONFIRMATION Bank Name: Sample Commercial Bank Account Numb` |
| `eng_blurry` (σ=1.8) | `eng` | 404 | 95 | 0.0000 | 0.0000 | 7 | `NIC Number: 199212304567 Full Name: Nimal Perera` |
| `eng_rotated_90` | `eng` | 309 | 95 | 0.0000 | 0.0000 | 3 | `NIC Number: 199212304567` |
| `sin_card` | `sin` | 1106 | 95 | 0.0303 | 0.2000 | 5 | `ජාතික හැඳුනුම්පත නම: නිමල්‌ පෙරේරා` |
| `tam_card` | `tam` | 790 | 95 | 0.0667 | 0.4000 | 5 | `தேசிய அடையாள அட்டை பெயர்‌: கமல்‌` |
| `mixed_eng_sin` | `eng+sin` | 1275 | 94 | 0.0313 | 0.2000 | 5 | `NIC Number: 921234567V නම: කසුන්‌` |

## Key Observations
- English printed synthetic identifiers (`199212304567`, `000451238901`, `921234567V`) achieved `0.0000` CER/WER across clear, mildly blurred, and 90° rotated captures, with warm worker reuse cutting latency from `2283ms` to `309–618ms`.
- Sinhala and Tamil recognition produced accurate visible Unicode characters; CER/WER differences were caused solely by Zero-Width Non-Joiner (`U+200C`) characters emitted next to virama/pulli marks by Tesseract's 4.0.0 traineddata.
- **Vision-only & live Groq AI extraction benchmarks**: **Not measured** in this shell because `GROQ_VISION_APPROVED` is disabled (`disabled_policy`) and no approved `GROQ_VISION_MODEL` or shell-level `GROQ_API_KEY` is configured.
- **Real photographed KYC accuracy**: Not yet benchmarked; synthetic clean fonts represent a lower bound on error rate compared to real camera captures.
