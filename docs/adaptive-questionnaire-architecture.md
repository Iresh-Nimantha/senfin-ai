# Adaptive Questionnaire Architecture (Phase 13)

## Runtime Context
This application preserves its existing **Vite + React 19 + Express + TypeScript** stack (`server.ts` and `src/`). Next.js App Router is unavailable in this sandbox runtime and was not introduced as a replacement.

## High-Level Architecture
1. **Authoritative Backend Engine (`server/questionnaire/`)**
   - `types.ts`: Versioned contracts (`QUESTIONNAIRE_RULES_VERSION = '2026.13.1'`, `QUESTIONNAIRE_SCHEMA_VERSION = '1.0.0'`, `FIELD_REGISTRY_VERSION = '2026.13.1-fields'`, `ANSWER_EXTRACTION_PROMPT_VERSION = '2026.13.1-interpret'`, `COMPLIANCE_QUESTION_PACK_VERSION = '2026.13.1-pending-legal-signoff'`).
   - `question-catalog.ts`: Multilingual (`en`, `si`, `ta`) field templates with explicit `legalTextLocked`, `requiredState`, `editableState`, and `approvalNotice` metadata.
   - `conditional-visibility-engine.ts`: Allowlisted deterministic AST evaluator (`always`, `never`, `equals`, `not_equals`, `in`, `not_in`, `exists`, `missing`, `greater_than`, `less_than`, `all`, `any`, `pending_rule_approval`). Never executes JavaScript or SQL.
   - `dependency-resolver.ts`: Directed dependency graph with DFS cycle detection and cascading invalidations (e.g. `bank_name` → `bank_branch`, `correspondence_same_as_residential = 'same'` → clears correspondence fields).
   - `field-component-resolver.ts`: Strict allowlisted input component mapping and leading-zero string identifier preservation.
   - `question-selection-engine.ts`: Selects missing, suggested-unconfirmed, invalid, conflicting, conditional follow-up, broker-corrected, and staff-review questions while skipping already-confirmed fields.
   - `questionnaire-generator.ts`: Combines Phase 12 reconciliation results, smart defaults (excluding prohibited fields), server draft values, and bank/branch registries into a versioned `QuestionnaireDefinition`.
   - `form-schema-builder.ts`: Groups standard fields (3–6 per card) and isolates compliance/consent declarations individually.
   - `questionnaire-progress.ts`: Computes completion strictly from confirmed required fields — never from chat message count, non-applicable fields, or unconfirmed suggestions.
   - `answer-validator.ts`: Authoritative server-side validator enforcing types, formats, date checks, OTP-gated phone guards, option membership, and bank/branch pairing when official seeds exist.
   - `answer-interpreter.ts`: Groq JSON-mode extraction (minimal PII-free context) with strict Zod validation, allowlist sanitization, ambiguity blocking, and deterministic offline fallback.
   - `draft-service.ts`: Owner-scoped server-side draft store (no sensitive KYC persisted in browser `localStorage`).
   - `answer-persistence.ts`: Prepare-and-confirm pattern with 15-minute expiry, idempotency replay guard, revision verification, and gated Supabase `save_application_details` / `compliance_answers` persistence.
   - `questionnaire-service.ts`, `missing-information-resolver.ts`, `category-collection-service.ts`, `questionnaire-versioning.ts`, `schemas.ts`.

2. **API Routes (`server/routes/phase13-routes.ts`)**
   - `GET /api/applications/:id/questionnaire`, `/active`, `/categories`, `/progress`, `/draft`
   - `POST /api/applications/:id/questionnaire/generate`, `/draft`, `/prepare-answers`, `/confirm-answers`, `/resume`, `/interpret`

3. **Frontend & Generative UI (`src/`)**
   - `src/lib/questionnaire/client-schema.ts`: Client-safe allowlisted condition evaluator, validation helpers, live progress calculator, preview parser, and clearly labeled synthetic preview seed.
   - `src/components/questionnaire/DynamicFormRenderer.tsx`: Responsive dynamic form renderer (`en`/`si`/`ta`) preserving entered values across language switches.
   - `src/components/questionnaire/QuestionnaireDialog.tsx`: Chat-first modal with category tabs, progress bar, conversational answer extraction bar, draft save, and review-before-confirm step.
   - `src/components/questionnaire/QuestionnaireCards.tsx`: 11 allowlisted Generative UI cards wired into `src/components/generative-ui/registry.tsx`.

## Separation of Responsibilities
Deterministic backend services always decide which questions are required, optional, conditional, valid, or blocking. Groq only explains questions conversationally or proposes unconfirmed structured candidates that must pass Zod validation and explicit applicant confirmation.
