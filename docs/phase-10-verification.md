# Phase 10 Verification Log

- **Phase**: `phase-10`
- **Document Pipeline Version**: `2026.10.1`
- **Authoritative Storage Bucket**: `cds-private-documents` (legacy `cds-documents-private` untouched; no bucket deletions, renames, or migrations performed)
- **Runtime Stack Adaptation**: Implemented on the existing Vite + React 19 + TypeScript + Express (`server.ts`) stack in this workspace, with authoritative Node.js document processing modules under `/server/documents/` and REST routes in `/server/routes/phase10-routes.ts`.
- **Registered Native Tools**: **56** unique Zod-v4-validated LangChain.js/Groq tools (`51` prior + `5` new Phase 10 tools: `get_document_quality`, `get_document_classification`, `get_document_processing_status`, `prepare_document_replacement`, `prepare_document_classification_confirmation`). Together with the existing document tools (`get_required_documents`, `get_uploaded_documents`, `get_document_status`, `get_missing_documents`, `prepare_document_upload`, `prepare_document_retry`), all 11 Phase 10 document tool capabilities are registered.
- **Migration Drafts**: **9** non-destructive review-only SQL drafts (`0001`–`0009` in `/supabase/migrations/`). Zero unapproved migrations applied to production Supabase.

## Changed & Added Files

- **New server document modules (`/server/documents/`)**: `types.ts`, `schemas.ts`, `lifecycle.ts`, `job-signer.ts`, `file-validator.ts`, `pdf-processor.ts`, `quality-assessor.ts`, `classifier.ts`, `preprocessor.ts`, `document-repository.ts`, `document-service.ts`.
- **New routes**: `/server/routes/phase10-routes.ts`.
- **New frontend modules**: `/src/lib/documents/client-validator.ts`, `/src/components/documents/CameraCaptureModal.tsx`, `/src/components/documents/DocumentCollectionDialog.tsx`, `/src/components/documents/DocumentPreviewModal.tsx`.
- **Updated server & config files**: `/server/config/env.ts` (added `groqVisionApproved`, `groqVisionModel`), `/.env.example` (added `GROQ_VISION_APPROVED`, `GROQ_VISION_MODEL`, `DOCUMENT_JOB_SIGNING_SECRET`), `/server.ts` (registered `registerPhase10Routes(app)`, updated `/api/health` and `/api/system/status` to `phase-10`), `/server/security/headers.ts` (updated `Permissions-Policy` to `camera=(self), microphone=(), geolocation=()`), `/server/agent/tools/definitions.ts` (catalog expanded from `51` to `56`).
- **Updated frontend files**: `/src/components/chat/MessageComposer.tsx` (wired multi-file upload and camera capture menu items), `/src/App.tsx` (replaced `AttachmentSecurityDialog` with `DocumentCollectionDialog` and connected `/api/documents/capabilities`).
- **Tests**: New `/tests/phase10.test.ts` (10 test blocks covering validation, PDF inspection, Sharp quality assessment, classification, preprocessing, lifecycle mapping, HMAC job signing, duplicate/versioning invariants); updated catalog count assertion in `/tests/phase06.test.ts` (`51` → `56`).
- **Documentation (16 deliverables under `/docs/`)**:
  - `document-upload-architecture.md`
  - `private-storage-contract.md`
  - `document-type-registry.md`
  - `document-lifecycle.md`
  - `mobile-camera-capture.md`
  - `document-quality-assessment.md`
  - `document-classification.md`
  - `document-preprocessing.md`
  - `pdf-processing.md`
  - `document-versioning.md`
  - `document-retention-policy.md`
  - `document-security-policy.md`
  - `document-background-processing.md`
  - `document-admin-integration.md`
  - `document-evaluation-suite.md`
  - `phase-10-verification.md`

## Automated Test, Build & Dependency Audit Results

- **Unit Test Suites (`npm test`)**: **78/78 passed** (exit `0`), including all 10 Phase 10 test blocks in `/tests/phase10.test.ts`.
- **TypeScript (`tsc --noEmit` / `lint_applet`)**: **0 errors**.
- **Production Build (`compile_applet`)**: **Succeeded** (`dist/` and `server.js`).
- **Dependency Audit (`bun audit`)**: **No vulnerabilities found** across **475 packages**.
- **Installed Packages**: `sharp`, `pdfjs-dist`, `react-dropzone` (single batched install).

## Live HTTP Security Probes (`http://localhost:3000`)

- `curl -sI` → `Permissions-Policy: camera=(self), microphone=(), geolocation=()`
- `GET /api/health` → `200` (`phase: "phase-10"`)
- `GET /api/documents/capabilities` → `200` (`pipelineVersion: "2026.10.1"`, `authoritativeBucket: "cds-private-documents"`, `documentUploadsEnabled: true`, `securityAuditVerified: false`, `groqVisionApproved: false`, `extractionPipelineEnabled: false`)
- `POST /api/documents/upload-intent` (missing `Origin`) → `403`
- `POST /api/documents/upload-intent` (valid `Origin`, unapproved `documentType: "passport"`) → `400`
- `POST /api/documents/upload-intent` (valid `Origin`, unauth valid body) → `401`
- `POST /api/documents/complete-upload` (valid `Origin`, unauth) → `401`
- `GET /api/applications/:id/documents` (unauth) → `401`
- `GET /api/documents/not-a-uuid` → `400`
- `GET /api/documents/:id/preview` (unauth) → `401`
- `POST /api/jobs/process-document` (missing HMAC signature) → `401`
- `DELETE /api/documents/:id` (missing `Origin`) → `403`

## Playwright Live Browser Verification

- **Round 1 Captures (pre-fix)**:
  - Desktop Upload Dialog `1440×900` (`.playwright-cli/p10-desktop-upload-dialog.png`): `1440/1440` zero horizontal overflow, 0 console errors.
  - Desktop Camera Modal `1440×900` (`.playwright-cli/p10-desktop-camera.png`): surfaced `Permissions policy violation: camera is not allowed in this document.` console error and raw snake_case heading `Capture nic front`.
  - Mobile Camera Modal `390×844` (`.playwright-cli/p10-mobile-camera.png`): `390/390` zero horizontal overflow.
- **Fixes Applied After Round 1**:
  - Updated `/server/security/headers.ts` from `camera=()` to `camera=(self), microphone=(), geolocation=()`.
  - Mapped raw `documentType` keys to readable titles (e.g., `Capture NIC (front)`) in `CameraCaptureModal.tsx`.
  - Changed translucent warning callout `bg-warning-surface/60` to opaque `bg-warning-surface` in `DocumentCollectionDialog.tsx`.
- **Round 2 Captures (post-fix, final code)**:
  - Desktop Upload Dialog `1440×900` (`.playwright-cli/p10-r2-desktop-upload.png`): solid opaque warning notice, drag-and-drop dropzone, document selector, and camera capture button rendered cleanly against solid white modal surface (`bg-surface-elevated`).
  - Desktop Camera Modal `1440×900` (`.playwright-cli/p10-r2-desktop-camera.png`): rendered heading `"Capture NIC (front)"`, NIC framing guidance, and graceful fallback file picker with **0 console errors and 0 warnings**.
  - Headless environment note: live hardware webcam streaming was not exercised because the verification container has no camera device; the permission-denied / unavailable-camera fallback path was verified end to end.

## Calibration & Type Fixes During Verification

- **Sharp Overexposure Calibration**: Clean white paper backgrounds legitimately contain near-white values (`240–252`); `quality-assessor.ts` counts true clipped saturation (`v >= 253`) and flags `overexposed` only when `meanB > 242 || overRatio > 0.85` (and `glare_detected` when `overRatio > 0.35 && contrast > 25 && meanB < 232`) to avoid false-positive rejections on crisp documents.
- **PDF.js & TypeScript**: Removed `isEvalSupported` (not present in this installed `pdfjs-dist` version's `DocumentInitParameters` type) and removed an unused `private readonly` constructor modifier in `document-service.ts`.

## External Dependencies, Staging Limitations & Future-Phase Gates

- **Supabase Direct DB/Storage Audit**: Direct SQL and Storage RLS policy verification is not connected in this container (`directDatabaseAuditConnected: false`, `securityAuditVerified: false`). The 9 SQL migration drafts in `/supabase/migrations/` remain review-only and unapplied; live signed Supabase Storage round-trips against `cds-private-documents` must be verified in staging after applying approved security remediation and RLS policies.
- **Ephemeral Intent & Sidecar Metadata Map**: `server/documents/document-repository.ts` currently holds pending upload intents and Phase 10 sidecar metadata in an in-memory map alongside persistent Supabase Storage and `public.senfin_documents`. For multi-instance production deployments, migrate this pending-intent and sidecar store to Redis / approved PostgreSQL tables once the corresponding migrations are applied.
- **Admin Dashboard Compatibility**: Separate Senfin CDS Admin Dashboard repository is not mounted in this workspace; shared contracts are documented in `/docs/document-admin-integration.md`.
- **Unapproved Optional Features & Future-Phase Gates**:
  - **Groq Vision Classification**: `GROQ_VISION_APPROVED=false` (defaults to `local_deterministic`; external vision calls require explicit privacy/DPA sign-off).
  - **Phase 11**: Intelligent OCR/vision field extraction (`extractionPipelineEnabled: false`).
  - **Phase 12**: Adaptive missing-information forms (`adaptiveFormsEnabled: false`).
  - **Phase 15**: Final consent capture & CDS broker submission (`finalSubmissionEnabled: false`).
