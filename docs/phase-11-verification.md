# Phase 11 Verification Log

- **Phase**: `phase-11`
- **Extraction Pipeline Version**: `2026.11.1`
- **Prompt Version**: `2026.11.1`
- **NIC Rules Version**: `lk-nic-v2026.1`
- **Runtime Stack Adaptation**: Implemented on the existing Vite + React 19 + TypeScript + Express (`server.ts`) stack in this workspace. All heavyweight OCR, PDF parsing, and Sharp image preprocessing run in Node.js under `/server/extraction/`, exposed via `/server/routes/phase11-routes.ts`.
- **Registered Native Tools**: **63** unique Zod-v4-validated LangChain.js/Groq tools (`56` prior + `7` new Phase 11 tools: `get_document_extraction_results`, `get_extraction_candidates`, `get_field_evidence`, `get_unreadable_fields`, `get_extraction_warnings`, `prepare_extraction_retry`, `prepare_extracted_field_review`). Existing `get_extraction_status`, `get_extracted_fields`, `get_field_conflicts`, `get_missing_fields`, and `prepare_document_replacement` were reused cleanly with zero duplicates.
- **Migration Drafts**: **10** non-destructive review-only SQL drafts (`0001`–`0010` in `/supabase/migrations/`, including new `0010_extraction_candidates_provenance_review.sql`). Zero unapproved migrations applied to production Supabase.

## Changed & Added Files

- **New server extraction modules (`/server/extraction/`)**:
  `types.ts`, `schemas/document-schemas.ts`, `prompts/extraction-prompts.ts`, `document-extractors/registry.ts`, `extraction-policy.ts`, `document-preprocessor.ts`, `pdf-text-extractor.ts`, `ocr-provider.ts`, `tesseract-provider.ts`, `vision-provider.ts`, `groq-vision-provider.ts`, `structured-text-extractor.ts`, `field-normalizer.ts`, `evidence-validator.ts`, `confidence-policy.ts`, `candidate-comparison.ts`, `extraction-fusion.ts`, `extraction-result-validator.ts`, `cross-document-prep.ts`, `extraction-repository.ts`, `extraction-job-service.ts`, `extraction-orchestrator.ts`, `evaluation.ts`.
- **New routes & SQL draft**: `/server/routes/phase11-routes.ts`, `/supabase/migrations/0010_extraction_candidates_provenance_review.sql`.
- **Updated server & config files**: `/server/config/env.ts`, `/.env.example`, `/server.ts`, `/server/agent/tools/definitions.ts`.
- **New & updated frontend components**:
  - `/src/components/documents/EvidenceViewerModal.tsx` (new protected evidence viewer)
  - `/src/components/documents/DocumentCollectionDialog.tsx` (live `/api/extraction/capabilities` strip + Evidence policy modal trigger)
  - `/src/components/generative-ui/cards.tsx` (enhanced `ExtractionProgressCard` with 7 real milestones and indeterminate indicator)
  - `/src/components/generative-ui/forms.tsx` (enhanced `ExtractedFieldsForm` with optional `onInspectEvidence` action)
  - `/src/components/onboarding/OnboardingStageBar.tsx` (updated fallback gate notice)
- **Tests**: New `/tests/phase11.test.ts` (12 comprehensive blocks executing real Tesseract.js OCR, PDF.js, NIC rules, fusion, jobs, security, metrics); updated tool count assertions in `/tests/phase06.test.ts` (`56` → `63`).
- **Installed Packages (single batched install)**: `tesseract.js`, `@tesseract.js-data/eng`, `@tesseract.js-data/sin`, `@tesseract.js-data/tam`.
- **Documentation (17 deliverables under `/docs/`)**:
  - `hybrid-extraction-architecture.md`
  - `tesseract-ocr-configuration.md`
  - `multilingual-ocr-strategy.md`
  - `pdf-text-extraction.md`
  - `groq-vision-configuration.md`
  - `structured-extraction-prompts.md`
  - `document-extraction-schemas.md`
  - `extraction-candidate-contract.md`
  - `field-provenance.md`
  - `extraction-fusion-engine.md`
  - `extraction-confidence-policy.md`
  - `nic-processing-rules.md`
  - `extraction-job-architecture.md`
  - `extraction-security-policy.md`
  - `extraction-evaluation-dataset.md`
  - `extraction-evaluation-results.md`
  - `phase-11-verification.md`

## Automated Test, Build & Dependency Audit Results

- **Unit & Integration Tests (`npm test`)**: **90/90 passed** (exit `0`), including all 12 Phase 11 blocks (real English, Sinhala, Tamil, and mixed `eng+sin` Tesseract.js OCR; PDF.js native/mixed/scanned/corrupted PDF extraction; privacy-gated Groq Vision refusal; Sri Lankan NIC parser; dependency-aware fusion & conflict detection; confirmed-value protection; prompt-injection isolation; job leases/recovery/idempotency; end-to-end orchestrator).
- **TypeScript (`tsc --noEmit` / `lint_applet`)**: **0 errors**.
- **Production Build (`compile_applet`)**: **Succeeded** (`dist/` and `server.js`).
- **Dependency Audit (`bun audit`)**: **No vulnerabilities found (checked 490 packages)**.

## Real OCR Benchmark Summary (Synthetic Fixtures)

- `eng_nic_clear`: CER `0.0000`, WER `0.0000` (`2283ms` cold worker init)
- `eng_bank_clear`: CER `0.0000`, WER `0.0000` (`618ms` warm worker)
- `eng_blurry` (σ=1.8): CER `0.0000`, WER `0.0000` (`404ms`)
- `eng_rotated_90`: CER `0.0000`, WER `0.0000` (`309ms`)
- `sin_card`: CER `0.0303`, WER `0.2000` (`1106ms`, U+200C emitted next to virama)
- `tam_card`: CER `0.0667`, WER `0.4000` (`790ms`, U+200C emitted next to pulli)
- `mixed_eng_sin`: CER `0.0313`, WER `0.2000` (`1275ms`, exact NIC `921234567V` + Sinhala text)

Full details in `/docs/extraction-evaluation-results.md`.

## Live HTTP Security Probes (`http://localhost:3000`)

- `GET /api/health` → `200` (`phase: "phase-11"`)
- `GET /api/extraction/capabilities` → `200` (`pipelineVersion: "2026.11.1"`, `extractionPipelineEnabled: true`, `tesseractAvailable: true`, `availableOcrLanguages: ["eng", "sin", "tam"]`, `trainedDataSource: "local_npm_packages"`, `externalAiApproved: true`, `groqConfigured: true`, `groqExtractionModel: "llama-3.3-70b-versatile"`, `visionCapabilityStatus: "disabled_policy"`, `directDatabaseAuditConnected: false`)
- `GET /api/system/status` → `200` (`phase: "phase-11"`, `tools: 63`, `migrationDraftsCount: 10`)
- `GET /api/documents/not-a-uuid/extraction` → `400`
- `GET /api/documents/:id/extraction` (unauth) → `401`
- `GET /api/extraction/jobs/:id` (unauth) → `401`
- `POST /api/extraction/jobs/:id/retry` (no Origin) → `403`
- `GET /api/applications/:id/{extracted-fields,field-conflicts,missing-fields}` (unauth) → all `401`
- `GET /api/extracted-fields/:id/evidence` (unauth) → `401`
- `POST /api/extracted-fields/:id/confirm` (no Origin) → `403`
- `POST /api/jobs/extract` (missing HMAC signature) → `401`

## Playwright Live Browser Verification

- **Round 1**: Captured `.playwright-cli/p11-desktop-collection.png` (`1440×900`), `.playwright-cli/p11-desktop-evidence.png`, and `.playwright-cli/p11-mobile-evidence.png` (`390×844`, `390/390` zero overflow, **0 console errors, 0 warnings**). Caught 3 minor visual polish issues: `Evidence policy` button wrapping on desktop, raw `nic front` subtitle in `EvidenceViewerModal`, and vertical icon misalignment on wrapped mobile heading.
- **Round 2 (post-fix)**: Captured `.playwright-cli/p11-r2-desktop-collection.png` (`1440×900`, crisp single-row right-aligned `Evidence policy` button) and `.playwright-cli/p11-r2-mobile-evidence.png` (`390×844`, `NIC (front)` label, top-aligned shield icon, `390/390` zero overflow, **0 console errors, 0 warnings**; browser cleanly closed).

## External Dependencies & Remaining Blockers

- **Groq Vision External AI Gate**: `visionCapabilityStatus` remains `disabled_policy` until explicit privacy approval (`GROQ_VISION_APPROVED=true` + `DOCUMENT_EXTERNAL_AI_ENABLED=true`) and a verified vision-capable `GROQ_VISION_MODEL` are configured. Live Vision-only and shell-level Groq extraction benchmarks were therefore not executed.
- **Supabase Direct DB/Storage Audit**: Not connected in this container (`directDatabaseAuditConnected: false`). Migrations `0001`–`0010` remain unapplied review drafts.
- **Scanned PDF Rasterization**: Native PDF text extraction and mixed-page classification work directly in Node via `pdfjs-dist`; converting scanned PDF pages to bitmaps requires a PDF rasterizer worker binary or pre-rendered page buffers.
- **Process-Local Sidecar Store**: Pending jobs and full candidate/evidence records use an in-memory map alongside persistent Supabase tables (`extraction_jobs`, `senfin_extracted_fields`); migrate to Redis/PostgreSQL tables for multi-instance production after applying migrations `0006` and `0010`.
- **Real KYC Evaluation Set & Admin Dashboard**: Separate Senfin CDS Admin Dashboard repository is not mounted here; real photographed Sinhala/Tamil/English KYC accuracy and handwriting remain unmeasured pending an approved anonymized dataset.
- **Future-Phase Gates**: Adaptive missing-info forms (`Phase 12`), final consent & broker submission (`Phase 15`) remain disabled.
