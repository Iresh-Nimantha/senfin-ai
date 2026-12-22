# Development Roadmap

## Phase 01 — Foundation & Safe Shell (Completed)
- Modular client/server separation, strict TypeScript, Tailwind v4 Senfin theme, multilingual fonts (`Inter`, `Noto Sans Sinhala`, `Noto Sans Tamil`).
- Responsive ChatGPT-inspired UI with collapsible desktop sidebar, mobile drawer, conversation search, light/dark modes, notifications, profile menu, loading/empty/error/retry states.
- Five-stage onboarding UI mapped strictly to DB stages (`verify`, `complete`, `review`), hidden until explicit registration intent.
- Typed repository interfaces for the 17 authoritative shared Supabase tables.
- Server-side Groq AI integration interface and gated API routes.
- Database compatibility contract and security remediation plan.

## Phase 02 — Security Remediation & Authenticated Sessions
- Execute approved staging/production remediation plan (`TRUNCATE` revocations, RLS across 24 tables, RPC audit, private Storage buckets).
- Activate Supabase SSR authentication and real `profiles` lookup.
- Enforce user-scoped `assistant_messages` persistence and real notification feeds.

## Phase 03 — Live Groq AI & LangChain.js Orchestration
- Connect server-side `GROQ_API_KEY` and stream live SSE/chunked tokens from `/api/chat`.
- Wire read-only tools (`list_broker_directory`, `get_application_status`, policy lookup).
- Add Sinhala and Tamil response QA across CDS terminology.

## Phase 04 — Hybrid RAG & Document Processing
- Enable `pgvector` in `extensions` schema for hybrid keyword + vector search over approved Senfin & CDS guidance.
- Enable private KYC uploads to `senfin_documents`, trigger `extraction_jobs`, and implement dual OCR + Groq vision comparison into `senfin_extracted_fields`.

## Phase 05 — Adaptive Onboarding & Staff Coordination
- Adaptive questionnaires saving revisions into `application_details`.
- Explicit human-only confirmation flows for `category_confirmations`, `compliance_answers`, and `senfin_consents`.
- Live two-way staff communication via `broker_messages` and `broker_decision_requests`.
