# Senfin AI CDS Onboarding Assistant

A conversational assistant for Sri Lankan Central Depository Systems (CDS) account guidance, document upload/OCR extraction, adaptive KYC questionnaires, deterministic validation, submission readiness, broker messaging, and targeted correction resubmission.

> **Production Status: HOLD** — Complete external Supabase RLS policy/audit checks, legal sign-off, live OAuth/SMS OTP testing, and Admin Dashboard integration before enabling live traffic. See [`docs/production-readiness-report.md`](docs/production-readiness-report.md).

## Local testing

Use Node 22.14 or newer on the Node 22 line and npm. Use `npm ci` with
`package-lock.json`. The older Bun lockfile predates the npm dependency repair.
Copy [.env.example](.env.example) to `.env` once. Keep both `.env` and
`.env.local` private. Shell variables take priority, then `.env.local`, then `.env`.
Run `npm run dev` and open http://localhost:3000. Express handles /api and
/auth/callback before Vite middleware. No second frontend port or CORS proxy is needed.
Change PORT and APP_URL together. Use the same hostname throughout sign-in.

With blank service settings ALLOW_LOCAL_PREVIEW=true allows local UI and guest checks.
/api/health returns 200 and /api/health/ready returns 503. For integration tests set
ALLOW_LOCAL_PREVIEW=false and fill VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY
and GROQ_API_KEY. Restart after editing. Rebuild after changing browser settings.
Readiness checks configuration only. Verify sign-in and a chat response separately.

1. Use a staging Supabase project with the existing CDS schema. Compare
   [the read-only inspection](supabase/inspection/00_readonly_audit.sql) against
   the migration preconditions. The SQL drafts assume existing tables.
   Verify RLS, private cds-private-documents storage and Realtime policies.
2. Set Supabase Auth Site URL to http://localhost:3000 for local staging and
   allow http://localhost:3000/auth/callback. In Google Cloud create a web OAuth
   client with origin http://localhost:3000 and the exact Supabase provider callback
   https://PROJECT_REF.supabase.co/auth/v1/callback. Enter the client ID and secret
   in Supabase Auth's Google provider settings. Configure SMS there for phone tests.
3. Sign in with Google, reload and check /api/auth/session. Send a guest chat
   message in a private window. Use synthetic data and leave live gates off.

## Runtime Architecture

This container runs **Vite + React 19 + TypeScript + Express (`server.ts`)** (Next.js App Router is unavailable in this sandbox):

- `src/` — Browser-safe React UI, hooks, Tailwind CSS v4 styling, typed Generative UI (63 blocks), and Supabase browser client.
- `server/` & `server.ts` — Server-only LangChain.js + Groq agent (144 unique native tools), auth/boundary middleware, OCR/validation/submission/correction services, security headers, and Express API routes.
- `supabase/migrations/` — 15 review drafts plus the standalone 0016 conversation history migration.
- `tests/` — 17 automated test files (`155/155` passing).

## Key Safeguards

- **Authoritative schema preserved:** Maps strictly to the 22 existing shared Supabase tables with zero destructive migrations.
- **Fail-closed API boundaries:** Unknown `/api/*` paths return JSON `404`; protected routes return `401`/`403`; legacy `/api/onboarding/submit` and `/api/documents/upload` return `409` pointing to canonical endpoints.
- **Security headers & secret isolation:** `nosniff`, `Referrer-Policy`, `Permissions-Policy`, `CORP`, OAuth-popup-safe `COOP`, production-only `HSTS`, and zero API keys bundled into `dist/`.
- **Offline multilingual OCR ready:** Bundled `@tesseract.js-data` assets for English (`eng`), Sinhala (`sin`), and Tamil (`tam`).
- **Health probes:** `GET /api/health` and `GET /api/health/ready` (boolean subsystem flags only).

## Scripts

```bash
npm run dev        # Start Express + Vite on port 3000 with the example environment
npm run build      # Build split client bundle (dist/) and server bundle (server.js)
npm run start      # Run production Express server (node server.js)
npm run typecheck  # Strict TypeScript check (tsc --noEmit)
npm run test       # Run automated unit & contract tests (tsx --test tests/*.test.ts)
```

## Key Phase 18 Documentation

- [Production Readiness Report (HOLD)](docs/production-readiness-report.md)
- [Phase Audit Matrix (Phases 01–17)](docs/phase-audit-matrix.md)
- [Database Security Audit](docs/database-security-audit.md)
- [Requirement Traceability Matrix](docs/requirement-traceability-matrix.md)
- [Agent Tool Registry (144 Tools)](docs/agent-tool-registry.md)
- [Security Test Results](docs/security-test-results.md)
- [Performance Test Results](docs/performance-test-results.md)
- [Accessibility Audit](docs/accessibility-audit.md)
- [Phase 18 Verification Report](docs/phase-18-verification.md)
## Deploying the customer app on Vercel

Import this repository as a Vite project with Node.js 22. The checked-in Vercel configuration builds the frontend and OCR assets in `dist` and forwards API and OAuth callback traffic to the Node function. Set these variables in Vercel for the intended environment before building.

| Variable | Value |
| --- | --- |
| APP_URL | Exact HTTPS customer origin with no trailing slash |
| VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY | Shared Supabase project URL and publishable key |
| GROQ_API_KEY | Server-side Groq key |
| GROQ_MODEL, GROQ_EXTRACTION_MODEL | openai/gpt-oss-120b |
| ENABLE_LIVE_ONBOARDING, ENABLE_DOCUMENT_UPLOADS, DOCUMENT_EXTERNAL_AI_ENABLED | true for the live customer workflow |
| DOCUMENT_JOB_SIGNING_SECRET | A random server secret of at least 32 bytes shared by all instances |
| EMBEDDING_PROVIDER, EMBEDDING_MODEL, EMBEDDING_API_KEY | gemini, gemini-embedding-001 and a Google AI Studio key for semantic search |

Use the same Supabase project as the review dashboard. Register the exact customer origin followed by `/auth/callback` under Supabase Auth redirect URLs. Use separate staging credentials for preview deployments. Keep keys and signing secrets in server variables. The only browser variables are the two VITE_SUPABASE settings. Redeploy after changing them.

The customer app scans the complete document set locally and sends extracted text to Groq automatically when enabled. Bank extraction uses the first page and stops at recognized transaction headings. Managers can publish PDF, Markdown and text guidance in the dashboard under Governance → Knowledge. The shared Supabase index uses published versions for signed-in customers. Without a Gemini key, published documents use keyword search. Republish the same title and language after configuring the key to generate embeddings.

After deployment, check `/api/health`, `/api/intake/analysis` and `/ocr/worker.min.js`. Verify a staging login, batch upload, review and message reply. See [Vercel configuration](https://vercel.com/docs/project-configuration/vercel-json) and [Google embeddings](https://ai.google.dev/gemini-api/docs/embeddings).
