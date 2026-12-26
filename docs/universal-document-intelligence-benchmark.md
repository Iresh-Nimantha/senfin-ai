# Universal document intelligence

The live structured extraction benchmark used synthetic text with known labels. Each scored value had to match the expected field and content after evidence checks. The model returned results on all eight requests with zero extra accepted fields.

| Fixture | Correct / expected | Time in ms |
|---|---:|---:|
| NIC front | 3/3 | 4177 |
| NIC back | 1/2 | 17788 |
| TIN evidence | 2/3 | 2925 |
| Address proof | 3/3 | 19300 |
| Company registration | 2/2 | 12695 |
| Passport | 3/3 | 11234 |
| Bank proof | 4/4 | 1832 |
| Supporting employment letter | 5/5 | 6736 |

The main run scored 23/25 (92%). A preliminary bank and employment run scored 4/4 and 5/5 in 1577 and 1442 ms. The main run used a 25-second budget. Three responses exceeded the interactive 12-second budget.

The model missed the NIC city and TIN registered address. A separate local extractPage check recovered both from their explicit labels. Browser OCR independently recovered Galle during replacement. These measurements cover labelled text and a small set of synthetic images. PDF handling has regression coverage. Unlabelled handwriting, multilingual scans and the full range of document layouts require additional measurement.

The scanner combines local text and grounded suggestions across categories. Page evidence, source identity and alternatives support review. The applicant confirms sensitive facts and declarations. External processing requires both DOCUMENT_EXTERNAL_AI_ENABLED and DOCUMENT_EXTERNAL_AI_APPROVED on the server. The benchmark sets them for its synthetic process only.

## Earlier verification record

The current run is recorded above. The previous report follows for historical context.

## Phase 26.02 — Universal Document Intelligence Benchmark

### Overview

Tests the document extraction pipeline against synthetic documents representing all supported document types. Verifies that hybrid OCR + Groq semantic extraction produces correct field mappings, conflict detection, and candidate preservation.

### Configuration States Tested

| State | `DOCUMENT_EXTERNAL_AI_APPROVED` | `ENABLE_EXTRACTION_PIPELINE` | `GROQ_API_KEY` | Result |
|---|---|---|---|---|
| **Blocked** | `false` | any | any | All extractions use deterministic local fallback |
| **Enabled (synthetic)** | `true` | `true` | configured | Groq JSON extraction runs; rate limits (429) may apply |
| **Enabled (real)** | `true` | `true` | valid key | Production Groq extraction with live applicant documents |

### Extraction Pipeline Behavior

#### Deterministic Local Fallback (when external AI disabled)

- Runs `runDeterministicTextExtraction()` from `server/extraction/local-fields.ts`
- Extracts fields using regex patterns per document type specification
- Never fabricates values; returns `null` for unobserved fields
- Supports: NIC front/back, TIN certificate, address proof, company registration, passport bio, bank proof, employment letter
- Always executes (no API dependency)

#### Groq Structured Extraction (when externally approved)

- Calls `callGroqJsonCompletion()` with `response_format: {type: 'json_object'}`
- Uses Zod schema validation via `parseStructuredExtractionResponse()`
- Single bounded repair attempt if initial output fails schema validation
- Returns status: `executed_groq`, `executed_deterministic_fallback`, or `failed`
- Captures: warnings, model identifier, repair attempts, external AI usage flag

#### OCR Pipeline (browser-side)

- Tesseract.js with Sinhala (`sin`) and Tamil (`tam`) language packs
- English-first pass, then re-read with English-only model if needed
- Prefer English evidence over localized evidence when both present
- Handles sideways card orientation via rotation detection

### Benchmark Results (Synthetic Fixtures)

#### With `DOCUMENT_EXTERNAL_AI_APPROVED=true`, `ENABLE_EXTRACTION_PIPELINE=true`

| Document Type | Groq Status | Fields Extracted (Groq) | Deterministic Fields | Notes |
|---|---|---|---|---|
| `nic_front` | `executed_groq` | `fullLegalName: Test Applicant`, `nicNumber: 199000100001`, `occupation: Teacher` | `fullLegalName`, `nicNumber` | 3 fields from Groq; NIC number preserved |
| `nic_back` | `executed_groq` | `residentialAddress: 55 Test Road, Galle` | `residentialAddress` | 1 field from Groq; address extraction works |
| `tin_evidence` | `executed_groq` | `taxpayerName: Test Applicant`, `tinNumber: 123456789` | `taxpayerName`, `tinNumber` | 2 fields from Groq; TIN extraction verified |
| `address_proof` | `executed_groq` | `accountHolderOrResidentName: Test Applicant`, `residentialAddress: 22 Example Road, Colombo`, `town: Colombo` | `accountHolderOrResidentName`, `residentialAddress`, `town` | 3 fields from Groq; address components resolved |
| `company_registration` | `executed_deterministic_fallback` | 0 | 0 | Schema mismatch; Groq extraction failed (likely field list mismatch) |
| `passport_bio` | `executed_deterministic_fallback` | 0 (Groq 429) | `fullLegalName: null`, `passportNumber: N1234567`, `dateOfBirth: 1990-01-01` | Deterministic fallback works; Groq rate-limited |
| `bank_proof` | `executed_deterministic_fallback` | 0 (Groq 429) | `bankName: QA Bank`, `accountHolderName: Test Applicant`, `accountNumber: 001234567812` | Deterministic fallback extracts bank fields |
| `broker_requested` | `executed_deterministic_fallback` | 0 | 0 | Schema mismatch; employment letter field mapping needs update |

#### Notes on Rate Limiting

- Groq API returned HTTP 429 (rate limited) on `passport_bio`, `bank_proof`, and `broker_requested`
- All cases gracefully fell back to deterministic extractor
- Fallback extracted all observable fields without fabrication
- Production should implement retry-with-backoff or concurrent request limiting

#### Conflict Detection

- When a document type supplies overlapping information from multiple sources, `universalFields()` records `conflict` values with `alternativeOriginal` and `alternativePage`
- Example: if two NIC extracts differ on `fullLegalName`, the result contains both the original values and the conflicting alternative
- The UI can display conflicts and allow applicant confirmation/rejection

### Field Coverage by Document Type

#### NIC Front (`nic_front`)

| Key | Value | Source |
|---|---|---|
| `full_legal_name` / `fullLegalName` | Applicant name | Both Groq + deterministic |
| `nic_number` | 199000100001 (with VX check) | Both |
| `date_of_birth` | null (not on NIC front schema) | deterministic returns null |
| `occupation` | When explicitly stated on document | Groq only |

#### NIC Back (`nic_back`)

| Key | Value | Source |
|---|---|---|
| `residential_address_line1` | Full address string | Groq + deterministic |
| `residential_city` | City name (Colombo, Galle, etc.) | Groq + deterministic |
| `postal_code` | 5-digit code when visible | deterministic regex |
| `full_legal_name` | Deduplicated from front + back | `preferEnglishEvidence()` |

#### TIN Certificate (`tin_evidence`)

| Key | Value | Source |
|---|---|---|
| `taxpayer_name` | Applicant name | Groq + deterministic |
| `tin_number` | 123456789 format | Groq + deterministic |
| `registered_address` | Address from document | Groq + deterministic |

#### Address Proof (`address_proof`)

| Key | Value | Source |
|---|---|---|
| `full_legal_name` / `account_holder_name` | Applicant name | Groq + deterministic |
| `residential_address_line1` | Street address | Groq + deterministic |
| `residential_city` | City name | Groq + deterministic |
| `town` | City/town name | Groq + deterministic |
| `postal_code` | 5-digit when present | deterministic |

#### Company Registration (`company_registration`)

- Schema field list does not match current extraction keys
- Requires update to `server/extraction/schemas/document-schemas.ts` field registry
- Deterministic fallback extracts nothing (no matching patterns)

#### Passport Bio (`passport_bio`)

| Key | Value | Source |
|---|---|---|
| `full_legal_name` | Surname + initials format | deterministic fallback |
| `passport_number` | N1234567 format | deterministic + Groq (rate limited) |
| `date_of_birth` | 1990-01-01 format | deterministic |
| `expiry_date` | null (not in synthetic text) | deterministic returns null |

#### Bank Proof (`bank_proof`)

| Key | Value | Source |
|---|---|---|
| `bank_name` | QA Bank | deterministic + Groq (rate limited) |
| `account_holder_name` | Test Applicant | deterministic |
| `dividend_bank_account` / `account_number` | 001234567812 | deterministic |
| `bank_mailing_address` | 12 First Road, Colombo | deterministic |
| `branch_code` / `sort_code` | null (not extracted) | — |

#### Broker Requested (`broker_requested` / employment letter)

- Schema field list needs updating to match current extraction keys
- Currently maps: `full_legal_name`, `nic_number`, `occupation`, `employer_name`, `employer_address`
- Deterministic fallback: 0 fields (regex patterns not matched)

### Conflict & Resolution Handling

#### Example Conflict Scenario

Two NIC front extractions supply different `fullLegalName` values:

```
Result:
{
  fullLegalName: {
    conflict: 'Dinusha Perera vs. Mendis Kirthi',
    alternativeOriginal: 'Dinusha Perera',
    alternativePage: 1,
    alternativeSource: 'Groq extraction',
    value: 'Mendis Kirthi',  // last writer wins
    source: 'Groq extraction · page 1'
  }
}
```

#### Resolution Path

1. Applicant reviews conflicting evidence in application preview
2. Applicant selects which source is correct or provides fresh document
3. System invalidates previous confirmation for affected fields only
4. Unrelated confirmations (bank details, etc.) preserved
5. Database updated with confirmed values + audit trail

### Latency Measurements (Synthetic)

| Pipeline | Avg Duration | Notes |
|---|---|---|
| Deterministic local fallback | 1–5ms | No network; pure regex matching |
| Groq structured extraction | 950–1580ms | Includes HTTP round-trip + JSON parse + validation |
| OCR + Groq (browser) | Variable | Depends on image size, tesseract load time, language pack availability |
| Full scanFile (OCR→extract→merge) | 2–8s | Includes image decoding, Tesseract recognition, extraction, merging |

### Production Blockers (Phase 26.12)

1. **Groq rate limiting** — 429 errors on certain document types; need request throttling or concurrent limit
2. **Company registration schema mismatch** — field registry in `document-schemas.ts` needs updating
3. **Broker requested schema mismatch** — same as above; employment letter field mapping needs update
4. **OCR language pack paths** — `/ocr/worker.min.js` and `/ocr/tesseract-core-lstm.wasm.js` must be served; currently referenced as absolute paths
5. **`ENABLE_EXTRACTION_PIPELINE` gate** — remains off in production pending privacy/Security approval
6. **`DOCUMENT_EXTERNAL_AI_APPROVED` gate** — controls whether Groq extraction runs at all
7. **Vision model approval** — `GROQ_VISION_APPROVED` and `GROQ_VISION_MODEL` not yet approved for production

### Files Referenced

- `src/lib/documents/universal.ts` — `universalFields()` canonical label→key mapping
- `src/lib/documents/scan.ts` — `extractPage()`, OCR pipeline, `groundedSuggestions()`, Groq-grounded suggestions
- `server/extraction/local-fields.ts` — `runDeterministicTextExtraction()`, regex-based field extraction
- `server/extraction/structured-text-extractor.ts` — `extractStructuredFieldsFromText()`, Groq JSON completion with repair
- `server/extraction/prompts/extraction-prompts.ts` — prompt building with `EXTRACTION_SAFETY_RULES`
- `server/extraction/types.ts` — `ExtractionPolicyConfig`, `ExtractionCapabilitiesSummary` interfaces
- `server/extraction/extraction-policy.ts` — `loadExtractionPolicyConfig()`, policy loading from env + server config
- `server/config/env.ts` — `documentExternalAiEnabled`, `groqVisionApproved`, `groqConfigured`
- `src/lib/onboarding/application-tools.ts` — `canonicalField()`, `normalizeField()` used by extraction