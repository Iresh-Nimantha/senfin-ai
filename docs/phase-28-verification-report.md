# Phase 28 · Applicant onboarding

**Latest status** · [Supabase staging results and production protection rollout](phase-28-staging-verification.md). The approved legacy RLS migration is complete. Earlier deployment holds for that migration are historical. Application release remains on hold.

## Historical checks

27 December 2026 · Local verification · Release gates remain open

[Open the 45-screen gallery](phase-28-gallery.html) · [39 paired comparisons and six additional states](phase-28-visual-verification.md) · [UI measurements](phase-28-ui-ux-audit.md)

## Implemented

The applicant workspace now replaces the welcome area while editing. The composer stays available. Document collection groups NIC sides and bank alternatives. Live frame guidance, optional steady capture, evidence summaries, conflict comparison, optional field visibility and inbox access to correction requests use the existing application contracts. Staff screens, server services and schema are unchanged. UI/UX Pro Max was installed and its fintech guidance consulted.

## Verified locally

| Check | Result |
|---|---|
| Automated tests | 343 passed, zero failed, skipped or cancelled in 52.0 seconds. The previous suite contained 342 tests. |
| Static checks | Lint and typecheck both run TypeScript with no emit. Both passed. Git whitespace checks passed with Windows line-ending warnings. |
| Build | Vite client and esbuild server completed. |
| Local security check | CI secret and unsafe sink patterns found no matches in src, server or server.ts. This is a limited check. |
| Public inference | Live Groq classified “What is an equity security?” as investment. No applicant data was used. |
| Browser | Edge rendered the production client. Synthetic media exercised both NIC sides and retake. Injected permission denial exposed the fallback picker. A test PNG entered the queue. The two-page PDF opened with page controls. |
| Review | Three local PDFs produced field suggestions. A seeded address conflict was resolved. Sinhala input proposed an English name. The mobile introduction, documents, application and consent views rendered. |

Reproduce the suite with `node --import tsx --test --test-concurrency=2 --test-timeout=180000 tests/*.test.ts`. See [capture](live-nic-capture.md), [analysis](document-analysis-experience.md), [review](applicant-review-workspace.md) and [messages](senfin-messages-ux.md).

## Simulated and unverified

Browser requests used fixtures for authentication, application storage, broker messages, correction requests, validation failure and successful submission. No real submission took place. Preference saves failed against the fixture, so the language and dark screenshots demonstrate local rendering only. Some workflow labels remain English. The first mobile fixture lacked an application creation response and was replaced with a working synthetic flow. An auxiliary settings script used the wrong selector for Appearance. The language script reached the Appearance tab separately.

The shipped bank and branch lists lack approved data. External document analysis, physical camera calibration, real authentication, cross-session persistence, broker correction resubmission, end-to-end multilingual accuracy and accessibility certification remain unverified. The earlier dependency audit retry was rejected by automatic approval review because registry requests could disclose private package metadata. See [production blockers](remaining-production-blockers.md).

## Document collection

![Before](phase28/before-documents.png)

![After](phase28/documents.png)
