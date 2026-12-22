# Security Test Results (Phase 18)

**Date:** 2026-12-22

## Automated & Static Checks

- **Full unit & contract suite (`npx --yes tsx --test tests/*.test.ts`):** `155/155` passed, `0` failed (`13.2s`).
- **Static unsafe sink & secret scan (`src/`, `server/`, `server.ts`):** `0` hits for `dangerouslySetInnerHTML`, `eval(`, `new Function`, hardcoded Groq keys (`gsk_*`), or Supabase secret tokens (`sb_secret_*`).
- **`.env.example` hygiene:** Verified all 27 referenced variables documented with zero real credentials.
- **TypeScript strictness (`npm run lint` / `tsc --noEmit`):** Passed with `0` errors.

## Live HTTP Hardening & Boundary Probes (`http://localhost:3000`)

| Endpoint | Result | Expected | Pass |
|---|---|---|---|
| `GET /api/health` | `200` (`phase: "phase-18"`) | `200` | Yes |
| `GET /api/health/ready` | `200` (booleans only, zero secrets/model IDs) | `200`/`503` | Yes |
| `GET /api/nonexistent` | `404` JSON `API_NOT_FOUND` | `404` JSON | Yes |
| `GET /api/documents` | `404` JSON `API_NOT_FOUND` | `404` JSON | Yes |
| `GET /api/applications/:id/corrections` (unauth) | `401` | `401` | Yes |
| `POST /api/applications/:id/resubmit` (unauth) | `403` | `401`/`403` | Yes |
| `GET /api/notifications` (unauth) | `401` | `401` | Yes |
| `GET /api/memory` (unauth) | `401` | `401` | Yes |
| `POST /api/onboarding/submit` (legacy stub) | `409` `LEGACY_ENDPOINT_REPLACED` | `403`/`409` | Yes |

## Response Security Headers Verified

- `X-Content-Type-Options: nosniff`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `Permissions-Policy: camera=(self), microphone=(), geolocation=()`
- `Cross-Origin-Resource-Policy: same-site`
- `Cross-Origin-Opener-Policy: same-origin-allow-popups`
- `Strict-Transport-Security`: enabled conditionally when `NODE_ENV=production` (verified in `tests/phase18.test.ts`).
- `X-Powered-By`: removed.
- `X-Frame-Options`: intentionally omitted to preserve AI Studio iframe preview compatibility; configure CSP `frame-ancestors` per target production domain.

## Dependency Vulnerability Audit Limitation

- `npm audit --omit=dev` exited with `ENOLOCK` because this repository uses `bun.lock` rather than `package-lock.json`. Run `npm audit` or an SCA scanner (Snyk / Trivy / GitHub Dependabot) against a generated lockfile in CI prior to production release.
- Unused template dependency noted: `@google/genai` appears in `package.json` but is not imported anywhere in `src/`, `server/`, or `server.ts`.
