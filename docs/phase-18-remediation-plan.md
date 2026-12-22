# Phase 18.1–18.6 Remediation Plan & Execution Summary

**Date:** 2026-12-22
**Baseline Audit Decision:** `HOLD`
**Post-Remediation Decision:** `HOLD` (external organizational/infrastructure gates remain open; all independently resolvable sandbox defects fixed and verified).

| Phase | Scope | Status | Key Outcome |
|---|---|---|---|
| **18.1** | Supabase SQL security & RLS remediation | `REMEDIATED_OFFLINE` (`LIVE_DB_BLOCKED`) | Uncovered and activated commented-out RLS/REVOKE/POLICY blocks in `0013`–`0015`, added least-privilege `REVOKE`/`GRANT` to `0011`–`0012`, added immutability & append-only triggers. Live Postgres inspection remains blocked in sandbox. |
| **18.2** | Groq, Gemini embeddings, Hybrid RAG & Redis | `VERIFIED_IN_SANDBOX` (`EXTERNAL_KEYS_PENDING`) | Substituted retired `llama-3.3-70b-versatile` with `openai/gpt-oss-120b` (`selectedModelAvailable: true`, SSE TTFT `1063 ms`); added `server/rag/*` (EN/SI/TA Hybrid RAG + `gemini-embedding-001` 1024-dim adapter), `server/redis/client.ts`, distributed rate limiter, `0005` alignment, and `tests/phase08.test.ts`. |
| **18.3** | Live auth & mobile OTP verification | `PARTIALLY_VERIFIED` (`OAUTH_SMS_BLOCKED`) | Verified live 3-message server-side guest limit (`200, 200, 200, 429 GUEST_LIMIT_REACHED`), rollback on upstream failure, and UUID continuity code paths. Interactive Google OAuth & real SMS OTP require external accounts/provider. |
| **18.4** | Multilingual OCR benchmark | `BENCHMARKED_SYNTHETIC` (`REAL_DOC_DPA_PENDING`) | Executed real `sharp` + `tesseract.js` OCR benchmark across 8 synthetic EN/SI/TA cases (clean, old/new NIC, bank passbook, utility bill, blur, rotation). Exact critical field match `8/8` (`100%`). |
| **18.5** | Applicant & Admin Dashboard integration | `CONTRACT_VERIFIED` (`ADMIN_REPO_BLOCKED`) | Verified 140 Express routes, 22-table contract, 6 existing admin integration docs, and Phase 15–17 isolation tests. Separate Admin Dashboard repo & CSE CDS API unavailable in sandbox. |
| **18.6** | Final hardening, SCA, a11y, responsive QA | `VERIFIED_IN_SANDBOX` | `bun audit` (`0` vulnerabilities across 490 packages), removed unused `@google/genai`, added production CSP (`CSP_FRAME_ANCESTORS`), fixed dynamic `<html lang>`, passed 8-width responsive sweep (`320–1920px`, `0` overflow), `162/162` tests, `tsc --noEmit`, and production build. |
