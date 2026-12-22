# Final Release Gates (Phase 18.6)

**Date:** 2026-12-22
**Decision:** **HOLD**

| Gate | Requirement | Status | Evidence |
|---|---|---|---|
| G1 | Build, strict TypeScript & lint clean | `PASS` | `compile_applet` & `tsc --noEmit` (`0` errors) |
| G2 | Automated unit & contract tests | `PASS` | `162/162` passed (`0` failed), incl. `tests/phase08.test.ts` & `tests/phase18.test.ts` |
| G3 | Dependency security audit (`bun.lock`) | `PASS` | `bun audit v1.4.5`: `0` vulnerabilities across `490` packages |
| G4 | Static unsafe sink & secret scan + unused dep cleanup | `PASS` | `0` unsafe sinks/secrets; unused `@google/genai` removed from `package.json` |
| G5 | Security headers & production CSP (`frame-ancestors`) | `PASS` | Live dev headers verified; prod CSP + HSTS verified in `tests/phase18.test.ts` |
| G6 | Unknown `/api/*` JSON 404 & auth boundaries | `PASS` | `404` JSON, `401`/`403` auth boundaries, `409` legacy stub replacements |
| G7 | Responsive UI (`320–1920px`) & dynamic `<html lang>` | `PASS` | `0` overflow across all 8 widths (`320, 375, 390, 430, 768, 1024, 1440, 1920`); `useEffect` syncs `document.documentElement.lang` |
| G8 | Groq model availability, SSE TTFT & guest 3-msg limit | `PASS` | `openai/gpt-oss-120b` active; TTFT `1063 ms`; msg 4 returns `429 GUEST_LIMIT_REACHED` |
| G9 | Synthetic multilingual OCR benchmark | `PASS` | `8/8` critical exact matches across EN/SI/TA, blur, and 3° rotation |
| G10 | Live Supabase DB audit & RLS verification (`0001`–`0015`) | `BLOCKED` | SQL drafts remediated offline; live DB access & role tests pending |
| G11 | Production feature gates set `false` prior to launch | `ACTION_REQUIRED` | Sandbox currently sets `liveOnboardingEnabled: true` & `documentUploadsEnabled: true` |
| G12 | Production `GROQ_MODEL` env updated | `ACTION_REQUIRED` | Runtime env still set to retired `llama-3.3-70b-versatile` (guarded in code) |
| G13 | Live Google OAuth & real SMS OTP verification | `BLOCKED` | Requires interactive Google account & SMS provider test number |
| G14 | Staging Redis, Gemini embeddings & pgvector | `BLOCKED` | Requires `UPSTASH_REDIS_*`, `EMBEDDING_API_KEY`, and staging pgvector |
| G15 | Separate Admin Dashboard & CSE CDS API integration | `BLOCKED` | Requires external Admin repo, staff AAL2 accounts & official CDS API |
| G16 | Legal, DPA, real-doc OCR & bank seed sign-off | `BLOCKED` | Requires organizational/regulatory sign-off & `axe-core` audit on full gallery |
