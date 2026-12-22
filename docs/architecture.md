# Architecture Overview — Phase 01

## 1. Framework Adaptation

The requested target stack prefers **Next.js App Router**. This development container is pre-provisioned with **Vite 8 + React 19 + Express 4 + Tailwind CSS v4**. Rather than breaking container dev-server boot or pretending Next.js is running, Phase 01 mirrors Next.js server/client boundaries explicitly:

| Responsibility | Next.js Equivalent | Phase 01 Implementation |
| --- | --- | --- |
| App shell & UI | `app/layout.tsx`, `app/page.tsx` | `index.html`, `src/App.tsx` |
| API route handlers | `app/api/*/route.ts` | `server.ts` Express `/api/*` routes |
| Server-only AI / env | `lib/server/*` (`server-only`) | `server/ai/*`, `server/agent/*`, `server/config/*` |
| Shared domain logic | `lib/*` | `src/lib/agent/*`, `src/lib/onboarding/*`, `src/lib/validation/*` |
| Supabase clients | `utils/supabase/{client,server}.ts` | `src/lib/supabase/client.ts`, `server/supabase/server-client.ts` |

## 2. Module Layout

- `src/components/ui/` — Radix-backed accessible shadcn/ui primitives (`button`, `input`, `textarea`, `avatar`, `dialog`, `popover`, `dropdown-menu`, `separator`, `skeleton`, `tooltip`).
- `src/components/chat/` — `Sidebar` (desktop collapsible + mobile drawer), `TopBar`, `WelcomeScreen`, `MessageList`, `MessageComposer`, `MarkdownMessage`, `AttachmentSecurityDialog`.
- `src/components/onboarding/` — `OnboardingStageBar` (hidden by default; shown strictly during active or paused onboarding).
- `src/components/notifications/` — `NotificationBell`.
- `src/components/profile/` — `ProfileMenu` (synthetic preview profile, language switcher `en` / `si` / `ta`, theme switcher).
- `src/components/system/` — `SystemReadinessDialog` (TanStack Query reading safe `/api/system/status` booleans).
- `src/lib/supabase/types.ts` — Authoritative interfaces for the 17 shared Supabase tables.
- `src/lib/repositories/interfaces.ts` — Typed repository ports reusing existing tables.
- `src/lib/agent/intent.ts` — Deterministic multilingual intent detection preventing accidental registration triggers.
- `src/lib/onboarding/stage-mapping.ts` — Safe mapping from 5 UI stages to the 3 authoritative DB stages (`verify`, `complete`, `review`).
- `src/lib/rag/interfaces.ts` — Reserved Hybrid RAG & user-scoped memory ports ready for `pgvector`.
- `src/lib/documents/types.ts` — Dual OCR + Groq vision extraction comparison contracts.
- `server/ai/groq-client.ts` — Server-side Groq Chat Completions client (never imported by `src/`).
- `server/agent/orchestrator.ts` — LangChain-compatible tool registry descriptors and gated orchestration.

## 3. Data Flow & Security Boundaries

1. User enters a message in `MessageComposer`.
2. Client validates and sends `POST /api/chat` with `conversationId`, `message`, `onboardingActive`, `currentUiStage`, and recent context.
3. Server validates body via `chatRequestSchema` (Zod).
4. `handleChatTurn` runs intent detection, maps UI stage to authoritative DB stage, and checks `GROQ_API_KEY`.
   - If configured: invokes Groq strictly on the server with a 20s timeout.
   - If unconfigured: returns `phase01_preview_unconfigured` with structured reference guidance.
5. Client renders Markdown via `react-markdown` + `remark-gfm` with `sanitizeExternalUrl` blocking `javascript:` / `data:` links.
6. Upload and submission endpoints (`POST /api/documents/upload`, `POST /api/onboarding/submit`) explicitly reject requests with `403` while security gates are disabled.
