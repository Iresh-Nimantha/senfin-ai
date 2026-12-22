# Registration Workflow Architecture (Phase 09)

## Runtime Note
This environment runs **Vite + React 19 + TypeScript + Express (`server.ts`)** rather than Next.js App Router. Server workflow modules live under `server/workflow/` and REST routes live in `server/routes/phase09-routes.ts`, preserving direct portability to Next.js Route Handlers.

## Core Principles
- **Backend authoritative**: `RegistrationWorkflowService` (`server/workflow/registration-service.ts`) and `evaluateRegistrationWorkflow` (`server/workflow/workflow-engine.ts`) deterministically compute stages, requirements, tasks, progress, transitions, and readiness.
- **LLM as guide only**: LangChain.js + Groq native tools call read/prepare workflow services; the model never determines requirement completion, authorization, or submission readiness.
- **Chat-first shell**: Default view remains a general AI chatbot. The 5-stage progress bar appears only during active/paused onboarding or explicit registration intents.
- **Shared database**: Uses the existing Supabase project (`https://iuaezgsihmpenjtswzwa.supabase.co`) and authoritative tables without creating duplicate tables or running unapproved production migrations.

## Module Layout (`server/workflow/`)
- `types.ts` — Shared workflow types and rules version (`2026.09.1`).
- `schemas.ts` — Strict Zod v4 input validation rejecting client-supplied `status`/`stage`/`userId`.
- `condition-evaluator.ts` — Allowlisted declarative AST evaluator (no `eval`, SQL, or model code).
- `field-registry.ts` — Multilingual field definitions extending `src/lib/onboarding/field-registry.ts`.
- `document-registry.ts` — Conditional document requirements registry.
- `state-machine.ts` & `transition-policy.ts` — Shared Admin Dashboard status matrix + actor/revision guards.
- `stage-mapper.ts` — Deterministic 5-UI-stage to 3-DB-stage mapping (`en`/`si`/`ta`).
- `requirement-resolver.ts` — Requirement evaluation + SHA-256 category confirmation invalidation.
- `task-manager.ts` — Prioritized, parallel-capable registration task generation.
- `progress-calculator.ts` — Requirement-based progress model (never message counts).
- `next-action-resolver.ts` — Recommended action + parallel permitted actions.
- `readiness-service.ts` — Deterministic submission readiness + Phase 15 gate.
- `workflow-events.ts` — Idempotent, PII-sanitized events mapped to `senfin_audit_events`.
- `application-repository.ts` — Ownership-enforced, concurrency-safe Supabase repository.
- `workflow-engine.ts` — Pure engine returning `RegistrationWorkflowSnapshot`.
- `registration-service.ts` — High-level orchestration service.
