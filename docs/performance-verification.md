# Performance Verification

**Date:** 2026-12-22  
**Build Tooling:** Vite client bundle + esbuild server bundle (`npm run build`).

## Production Build Times

- **Vite client build:** `1.09s`
- **esbuild server bundle (`server.js`):** `93ms` (`1.7 MB`)

## Measured Production Bundle Sizes

All 9 heavy dialogs are lazy-loaded with `React.lazy()` and `<Suspense fallback={null}>` and mounted only when opened, removing approximately **`441 kB` raw (~`111 kB` gzip)** from the initial client payload.

### Core Initial Assets

| Asset | Raw Size | Gzip Size |
|---|---|---|
| `index.html` | `2.25 kB` | `0.80 kB` |
| `index.css` | `52.29 kB` | `9.51 kB` |
| `index.js` | `314.16 kB` | `67.67 kB` |
| `react-vendor.js` | `425.12 kB` | `130.69 kB` |
| `ui-vendor.js` | `266.68 kB` | `90.49 kB` |
| `supabase-vendor.js` | `234.23 kB` | `61.69 kB` |
| `markdown-vendor.js` | `197.25 kB` | `58.01 kB` |
| `forms-vendor.js` | `151.94 kB` | `46.22 kB` |

### Lazy-Split Dialog Chunks (Loaded On Demand)

| Dialog Chunk | Raw Size | Gzip Size |
|---|---|---|
| `HelpDialog` | `2.65 kB` | `0.96 kB` |
| `SystemReadinessDialog` | `5.82 kB` | `1.97 kB` |
| `BrokerMessagesDialog` | `12.44 kB` | `4.05 kB` |
| `ReadinessDialog` | `27.67 kB` | `7.66 kB` |
| `FinalReviewDialog` | `28.55 kB` | `7.96 kB` |
| `CorrectionsDialog` | `35.04 kB` | `8.36 kB` |
| `DocumentCollectionDialog` | `62.83 kB` | `18.62 kB` |
| `QuestionnaireDialog` | `93.34 kB` | `20.11 kB` |
| `SettingsDialog` | `172.84 kB` | `42.82 kB` |

## Runtime UX & Scroll Performance Optimizations

- **Smart sticky-bottom scrolling:** `MessageList` scrolls smoothly when a user sends a new message and auto-scrolls during assistant streaming only when the user is within `260px` of the bottom, avoiding forced scroll jumps while reading earlier messages.
- **Dev-artifact isolation:** Development-only UI gallery and internal readiness shortcuts inside `SettingsDialog` are gated behind `import.meta.env.DEV`, and `/api/dev/auth-diagnostics` returns HTTP `404` when `NODE_ENV=production`.
- **Stream lifecycle & responsiveness:** Active assistant streams are aborted cleanly when switching or clearing conversations, avoiding stale state updates.

## Observed Development-Server Paint Timings

Measured in headless Chromium against the local dev server (`http://localhost:3000`, unminified dev modules — **not** production field metrics):

- `domContentLoaded`: `1468 ms`
- `loadEvent`: `1473 ms`
- `First Contentful Paint (FCP)`: `1896 ms`

## Metrics Requiring Live Production Measurement

The following cannot be verified in a synthetic local sandbox and must be measured against real deployed traffic:

- Field Core Web Vitals (**p75 LCP**, **p75 INP**, **CLS**) via Real User Monitoring (RUM).
- Cold-start and warm-cache response latencies on the deployed runtime (`ais-dev-` / production host).
- End-to-end live Groq first-token latency (TTFT) and concurrent SSE streaming throughput under load.
- Supabase query latency and connection pooling behavior under authenticated multi-user load.
