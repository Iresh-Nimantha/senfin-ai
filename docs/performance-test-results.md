# Performance Test Results (Phase 18)

**Date:** 2026-12-22
**Environment:** Local AI Studio container (`http://localhost:3000`, Vite dev middleware for browser probe; production bundle inspected via `npm run build`).

## Bundle Optimization (`vite.config.ts` Manual Vendor Chunks)

| Asset | Before | After | Notes |
|---|---:|---:|---|
| Primary app JS (`index-*.js`) | `1.61 MB` (single chunk) | `634 KB` | ~61% reduction in primary chunk |
| `ui-vendor-*.js` | — | `249 KB` | Radix UI, lucide-react, motion |
| `supabase-vendor-*.js` | — | `229 KB` | Supabase JS/SSR client |
| `react-vendor-*.js` | — | `226 KB` | React 19 + React DOM |
| `markdown-vendor-*.js` | — | `160 KB` | react-markdown + remark |
| `forms-vendor-*.js` | — | `136 KB` | React Hook Form + Zod |
| `index-*.css` | `48 KB` | `48 KB` | Tailwind CSS v4 |
| Total `dist/` | `1.7 MB` | `1.7 MB` | Same total bytes, cacheable chunks |
| Server bundle (`server.js`) | `1.7 MB` | `1.7 MB` | Externalized Node deps |

## Browser Navigation Timing (Playwright Chromium, Desktop `1440x900`)

- `domContentLoadedEventEnd`: `1904 ms` (dev server unminified Vite mode)
- `loadEventEnd`: `1908 ms` (dev server unminified Vite mode)
- Console errors / warnings: `0 / 0`

## AI Model Routing Optimization

- Live probe against `/api/dev/agent-diagnostics?probeModels=true` confirmed the runtime environment's `GROQ_MODEL="llama-3.3-70b-versatile"` is **not available** on the connected Groq account (`selectedModelAvailable: false`, `fallbackModelAvailable: true`).
- `server/agent/orchestrator.ts` now falls back to `groqFallbackModel` on both `MODEL_NOT_FOUND` and pre-stream `RATE_LIMIT`, preventing wasted retries.
- **Action required:** Update runtime `GROQ_MODEL` env var to `"openai/gpt-oss-120b"` (already the default in `server/config/env.ts` and `.env.example`) to eliminate initial fallback latency.

## Load Testing Status

Synthetic multi-user k6/Artillery load testing against staging Postgres and Redis rate-limiting has **not** been executed in this sandbox. Schedule staging load verification prior to production launch.
