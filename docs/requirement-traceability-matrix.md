# Requirement Traceability Matrix (Phase 18)

Maps core product and regulatory requirements to implemented modules, automated tests, and runtime verification status.

| Requirement | Implementation | Automated Test Coverage | Verification Status |
|---|---|---|---|
| Authoritative 22-table Supabase contract | `src/lib/supabase/types.ts`, `supabase/migrations/0001–0015` | `tests/phase02.test.ts`, `tests/phase18.test.ts` | Static verified; live DB inspection `BLOCKED` |
| Responsive EN/SI/TA chat UI & Generative UI (63 blocks) | `src/components/**`, `src/lib/generative-ui/fixtures.ts` | `tests/phase03.test.ts`, `tests/phase17.test.ts` | `VERIFIED` (Playwright desktop + mobile) |
| Server-side auth & least-privilege API boundaries | `server/auth/**`, `server/routes/phase04–17-routes.ts` | `tests/phase04.test.ts`, live curl `401`/`403` | `VERIFIED` (boundaries); live OAuth pending |
| Unknown `/api/*` returns JSON 404 (no SPA leak) | `server.ts` (`app.all('/api/*', ...)`) | Live curl `/api/nonexistent` & `/api/documents` -> `404` | `VERIFIED` |
| Hardened HTTP security headers (iframe & OAuth safe) | `server/security/headers.ts` | `tests/phase18.test.ts`, live curl header probe | `VERIFIED` |
| Groq native tool agent (144 unique tools) + fallback | `server/agent/**`, `server/agent/tools/definitions.ts` | `tests/phase06.test.ts`, `tests/phase18.test.ts`, live `/api/chat` | `VERIFIED` (update runtime `GROQ_MODEL` env) |
| Local Tesseract OCR (`eng`, `sin`, `tam`) | `node_modules/@tesseract.js-data/*`, `server/routes/phase11-routes.ts` | `tests/phase11.test.ts`, `tests/phase18.test.ts` | `VERIFIED` |
| Deterministic validation & SHA-256 category confirmation | `server/validation/**`, `src/components/validation/**` | `tests/phase14.test.ts`, Playwright `p18-desktop-readiness.png` | `VERIFIED` |
| Atomic submission & consent separation | `server/submission/**`, `server/consent/**` | `tests/phase15.test.ts` | Unit verified; legal copy & `0013` policies pending |
| Admin messages & Realtime notifications | `server/communication/**`, `server/notifications/**` | `tests/phase16.test.ts` | Unit verified; Admin app & `0014` policies pending |
| Broker corrections & targeted resubmission | `server/corrections/**`, `src/components/corrections/**` | `tests/phase17.test.ts`, Playwright `p17-r2-*.png` | Unit & UI verified; `0015` policies pending |
| Health & readiness probes | `server.ts` (`/api/health`, `/api/health/ready`, `/api/system/status`) | Live curl probes | `VERIFIED` |
| Automated CI checks | `.github/workflows/ci.yml` | Pending first GitHub Actions run | `IMPLEMENTED_NOT_VERIFIED` |
