# Centralized Validation Architecture

## Overview
Phase 14 establishes a deterministic, server-authoritative validation engine under `server/validation/` for the Senfin AI CDS Onboarding Assistant (`VALIDATION_ENGINE_VERSION = 2026.14.1`, `VALIDATION_RULESET_VERSION = 2026.14.1-rules`).

## Design Principles
- **Deterministic Authority**: Rules execute inside a strictly allowlisted dispatcher (`server/validation/validation-rule-executor.ts`) with no `eval`, dynamic JS execution, or LLM judgment.
- **Role Separation**: Groq / conversational orchestration explains validation findings, guides corrections, and calls read/prepare tools; it cannot approve applications, waive blockers, or bypass rules.
- **Fail-Safe Semantics**: When the validation service or a required dependency is unavailable, rules emit `status: 'unavailable'` rather than falsely reporting `passed`.
- **Reuses Existing Foundations**: Integrates with Phase 02 field registry, Phase 08–11 document/extraction repositories, Phase 12 reconciliation outputs, and Phase 13 adaptive questionnaire state without introducing a second answer store.

## Core Modules
- `server/validation/types.ts` — Shared contracts and version constants.
- `server/validation/validation-rule-registry.ts` — Versioned declarative rule catalog.
- `server/validation/validation-severity-policy.ts` — Authority/lifecycle gating and severity precedence.
- `server/validation/validation-dependency-graph.ts` — Reverse dependency indexes and DFS cycle detection.
- `server/validation/validation-engine.ts` — Full and scoped rule evaluation runner.
- `server/validation/incremental-validation.ts` — Targeted revalidation for changed fields/documents.
- `server/validation/validation-error-resolver.ts` — Root-cause deduplication, resolution planning, and model-safe sanitization.
- `server/validation/validation-result-repository.ts` — Owner-scoped run/result persistence abstraction (in-memory adapter in sandbox; SQL review draft in `supabase/migrations/0012_validation_confirmation_review.sql`).
- `server/validation/readiness-service.ts` — Readiness synthesis mapped to existing DB statuses.
- `server/validation/validation-service.ts` — Orchestration layer wired to `server/routes/phase14-routes.ts`.

## Runtime Boundary
Production Supabase PostgreSQL is not directly reachable from this sandbox (`ENABLE_LIVE_ONBOARDING=false`). Persistence uses owner-scoped in-memory repositories and guest preview mode computes SHA-256 hashes locally in the browser via Web Crypto.
