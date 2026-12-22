# AI Agent Architecture (Phase 06)

## Runtime Disclosure
This workspace runs **Vite 8 + React 19 + Express 4 (`server.ts`) + Tailwind CSS v4** rather than Next.js App Router. All agent logic runs strictly server-side inside Express, preserving the existing Supabase Auth, phone verification, and shared 22-table database architecture.

## Framework Choice
- **Primary orchestration layer**: **LangChain.js** (`@langchain/core` + `@langchain/groq` `ChatGroq`) with native Groq tool calling.
- **Transport**: Server-Sent Events (`text/event-stream`) from `POST /api/chat`, consumed directly by `src/App.tsx` via `ReadableStream`.
- **Single agent loop**: No competing agent frameworks or LangGraph loops are introduced.
- **Provider**: Strictly **Groq** (`GROQ_API_KEY`, `GROQ_MODEL`, `GROQ_FALLBACK_MODEL`). Gemini is not substituted.

## Module Layout
- `server/agent/orchestrator.ts` — Bounded LangChain.js + Groq native tool-calling loop, SSE emission, retry/fallback handling, prompt-injection refusal.
- `server/agent/model-provider.ts` — `ChatGroq` factory, `/openai/v1/models` availability probe, error classifier.
- `server/agent/persona.ts` — Versioned Senfin AI persona (`v1.0.0`).
- `server/agent/intent-router.ts` — 30-intent router, EN/SI/TA/mixed/Romanized Sinhala detection, prompt-injection check, continuation detection.
- `server/agent/context-builder.ts` — Separates `InternalAuthorizationContext` from `ModelVisibleAgentContext`; enforces token-budgeted history trimming.
- `server/agent/authorization.ts` — Centralized tool authorization guard.
- `server/agent/tools/definitions.ts` — 39 strict Zod-validated tool implementations reusing authoritative Supabase tables.
- `server/agent/tool-registry.ts` — Converts Zod v4 schemas to OpenAI/Groq JSON Schema tool definitions filtered by caller verification level.
- `server/agent/tool-executor.ts` — Validated, authorized, timed, PII-sanitized tool execution wrapper.
- `server/agent/response-schema.ts` — Shared response contract and SSE event protocol.
- `server/agent/response-validator.ts` — Hidden-reasoning stripping, secret/PII redaction, strict Zod UI validation, allowed-action suggestion filtering.
- `server/agent/task-continuity.ts` — Pending task preservation across informational interruptions and pronoun reference hints.
- `server/agent/suggestions.ts` — Post-turn state-aware follow-up suggestions.
- `server/agent/conversation-service.ts` — Best-effort persistence into `assistant_messages`.
- `server/agent/observability.ts` — Sanitized execution event ring buffer and dev-only diagnostic feed.
