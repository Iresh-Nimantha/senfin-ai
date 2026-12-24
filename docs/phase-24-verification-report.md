# Phase 24 verification · 23 December 2026

## Scope

The local implementation extends the existing chat event stream, preparation draft, browser OCR, saved review and privacy settings. No database migration, live evidence transfer, remote document inference or production deletion ran. Production release remains blocked. See [release gates](remaining-production-blockers.md).

## Automated checks

- TypeScript and lint both use tsc --noEmit. Both passed. The production Vite and esbuild build passed. The working-tree whitespace check passed.
- The complete Node suite passed 286 tests including seven new tests. The new route tests inject an in-memory Supabase-shaped fixture. They exercise per-detail removal, draft erasure, combined operations, incomplete memory deletion followed by retry, disabling extraction, protected scopes, stale revisions, phrase mismatch, expiry, replay and foreign owner and session isolation. These do not prove deployed RLS, storage permissions, actual cross-device cache eviction or absence of future memory recreation.
- The dependency tree passed npm ls --all --offline. Sandbox DNS failed during npm audit. Automatic approval review rejected the registry retry because it would disclose project dependency metadata. No current advisory result is available.

## Browser measurements

The existing Edge Playwright script used localhost with intercepted API requests, synthetic applicant fields, a generated NIC image and a generated bank PDF. OCR, PDF handling, UI interactions and schema parsing ran locally. Values below are single wall-clock samples including UI work, not production service latencies.

| Viewport | NIC through review and reopening files | Bank sequence | Journey through resumed question |
| --- | ---: | ---: | ---: |
| 390 × 844 | 3.824 s | 4.878 s | 22.880 s |
| 1440 × 900 | 4.281 s | 3.527 s | 20.461 s |

Both flows exercised introduction discard and acceptance, held sensitive text, file selection, processing warning, automatic review, replacement, leading zero preservation, account correction and confirmation, reload, conversational correction, one remaining question, restored complete preview with reduced motion and privacy intent routing. The desktop flow also collapsed and reopened the activity list, reloaded during OCR and reselected an interrupted file. Both final runs exercised local PDF preview. A second desktop run with the PDF preview and concurrent compiler and regression checks took 12.051 s for the NIC sequence, 17.838 s for the bank sequence and 53.572 s through the resumed question. The concurrent full regression run took 67.926 s and Vite reported 5.46 s. No OCR accuracy benchmark was repeated.

## Outstanding verification

- Run the actual model stream with authorized credentials and measure tool cancellation, scroll anchoring under long streams, keyboard resizing on physical mobile devices, screen reader output and high-contrast themes.
- Use approved test users for Supabase save/read-back, recent authentication claims, memory and preference availability, simultaneous sessions, storage versions and policy tests. The synthetic browser intercepted network calls. The privacy route fixture tested JSON responses, leaving live streamed deletion feedback and partial disconnects unverified.
- The local scan supports reselection after interruption. Durable processing jobs, restoration of the original file after browser restart, an authoritative conditional document feed, general dependency closure and expanded approved reference data are outstanding.
- Automated deletion is bounded to the categories listed in [the deletion policy](personal-data-deletion-policy.md). Account termination, private object deletion, permanent history removal, profile erasure and backup expiry are unavailable. Legacy anonymous access remains a production blocker.
