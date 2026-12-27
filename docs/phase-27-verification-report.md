# Phase 27 verification report

27 December 2026 · Local build with synthetic applicants

| Check | Result |
| --- | --- |
| Full TypeScript test suite | 342 passed, 0 failed, 0 skipped and 0 cancelled in the final run. The starting workspace had 337 passing tests including the registration language changes. |
| Static checks | npm run typecheck, npm run lint and git diff --check passed. Lint uses the same TypeScript command as typecheck. |
| Production build | npm run build completed for Vite and the server bundle. |
| Local security scan | The CI secret and unsafe sink pattern check found no matches in src, server or server.ts. |
| Dependency audit | Incomplete. The sandbox could not reach the npm registry. Automatic approval review rejected the network retry because package metadata might expose private dependencies. |
| Browser tests | Both phase27-browser.cjs and phase29-browser.cjs passed in headless Edge at mobile and desktop widths. The desktop runs used the final build. All external browser requests were intercepted or blocked. |
| Live Groq | Public synthetic prompts only. The configured provider classified a bid–ask question as trading and a bread question as outside. Guest chat produced Sinhala, Tamil and English responses. A mixed dividend and recipe request stayed on the financial topic. The bread request received the scope notice. |

## Reproduction and findings

Run `node --import tsx --test --test-concurrency=2 --test-timeout=180000 tests/*.test.ts` from the project root. The final run took about 71 seconds. An earlier concurrent run timed out in the PDF/OCR suite. The isolated suite passed all 12 tests, and a serial full run also passed. The OCR suite uses real local Tesseract language data and synthetic images. PDF tests include native, mixed, scanned and corrupt fixtures.

After a production build, run `node --import tsx tests/phase27-browser.cjs` and `node --import tsx tests/phase29-browser.cjs` with Playwright and Edge available. Set SENFIN_TEST_DESKTOP to 1 for desktop. The first fixture implements prepare, confirm, event and read-back responses. It checks English occupation, date correction, no premature scan, explicit Groq opt-in, batch processing, suggestions, reload and bank replacement. The second checks contact preview, refusal of premature submission, consent, submission status and inbox. These fixtures exercise a simulated backend.

The live model produced confusing Sinhala bid and ask terminology and incomplete Tamil limit-order guidance. The application now serves cited reference explanations for those terms and stock ownership. Local regression tests check the localized text and reference links. See [financial sources](financial-knowledge-base.md).

The new domain tests exercise 16 document-type strings through the page parser, corroboration and replacement, conflicting evidence, tax address isolation, grounded output validation, applicant-specific reads, changed and deleted answers, masked identifiers, failed writes, mixed prompts, role overrides and language routing. A parser test does not establish approval for a new upload slot. Existing tests cover revision conflicts, cache invalidation and owner isolation.

## Checks still outstanding

No production writes, trades, real customer documents or live document OCR transmissions were used. External document processing approval was not enabled. Browser services and private Supabase lookups used test doubles. Live RLS, concurrent deletion, retention, broker publication, real document accuracy, production submission and dependency advisories still require verification. See [the production hold](remaining-production-blockers.md).
