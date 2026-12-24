# Phase 20 verification · 23 December 2026

## Scope

Implemented a private preparation workflow across chat, draft review, local document analysis and questionnaire handoff. The [registry](cds-registration-field-registry.md) contains 84 potential preparation fields, including optional and pending entries. These are not 84 mandatory fields. See the [architecture](intelligent-onboarding-architecture.md) and [production blockers](remaining-production-blockers.md).

## Checks run

- npm run typecheck, npm run lint (the same TypeScript check), npm run build and git diff --check passed. npm audit reported zero known dependency vulnerabilities.
- npm test passed 195 tests with local environment values blanked in the test process, including 13 Phase 20 tests. Examples cover employment categories, old and new NICs, bank values, conditional address, PEP and tax follow-ups, conflicting evidence, rejection and dependent changes.
- Migration 0017 was applied to the connected Supabase project. A rolled-back transaction verified owner visibility and invisibility to a second authenticated UUID. Anonymous GET /api/intake returned 401. Cross-origin PUT returned 403. Eight disallowed draft keys failed schema validation. This is not a penetration test.
- npm run dev, [health](http://localhost:3000/api/health) and [system status](http://localhost:3000/api/system/status) checked on port 3000. Live onboarding, document uploads and final submission were false.
- Run node --require tsx/cjs tests/intake-browser.cjs with Playwright resolvable and Edge installed. This test intercepts API calls and uses synthetic session and draft responses. It uses the real Vite UI, PDF.js, Tesseract worker, model files and draft payload validator. The 390 × 844 test covered discarding a chat suggestion, blocking a synthetic OTP, introduction, image scan, bank PDF, one account-number correction and confirmation, no dialog horizontal overflow, reload, missing information and resume. No actual customer data, third-party account sign-in or SMS was used.

## Measurements

The final mobile run measured 1.963 seconds from Scan to the NIC result and 0.876 seconds from Analyze documents to a bank number in the UI. The average across those two different single-page fixtures was 1.420 seconds. A concurrent regression run took 10.562 and 3.048 seconds. Early testing had a first-load timeout. OCR and PDF dependencies now prebundle in Vite.

Run node --import tsx tests/intake-benchmark.ts for the deterministic component checks. Eight of eight labeled text values matched, with four additional name components suggested. Six of six targeted conditional omissions were present. Four of four deliberate field conflicts surfaced, and four equal-value pairs had no conflict. Eight early prompts produced no repeats on one scripted path. These tiny examples measure mapping and decision logic, not real-world OCR accuracy, customer correction frequency or regulatory coverage.

Real model suggestion acceptance and rejection rates, general user correction frequency, end-to-end completion time and assistant latency remain unmeasured. Draft suggestions here are deterministic. Test the approved model separately with consent before measuring adoption. No live identity checks, actual cross-device session recovery, broker submission, fully multilingual field review, or real-document accuracy study was performed.

## Local exercise

Open http://localhost:3000 and sign in. Verify mobile in the secure form. Select Start CDS draft, describe work and goals, then choose Suggest answers. Use Add documents with synthetic files. Check the page source and correct each result. Wait for Saved. Reload, open Review draft and Resume, and ask “What information is missing?” in chat. Use the questionnaire handoff only for eligible fields. Keep test data synthetic until the release gates are approved.
