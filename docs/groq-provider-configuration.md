# Groq Provider Configuration

## Environment Variables (`.env.example`)
All credentials stay strictly server-side:
- `GROQ_API_KEY` — Server-only Groq API key (never prefixed with `VITE_` or `NEXT_PUBLIC_`).
- `GROQ_MODEL` — Primary tool-calling model (default `llama-3.3-70b-versatile`).
- `GROQ_FALLBACK_MODEL` — Fallback model used only if the primary model returns `404` / unavailable (default `llama-3.1-8b-instant`).
- `AI_MAX_TOOL_ITERATIONS` — Hard ceiling on tool-calling loop iterations (default `6`, clamped `1–12`).
- `AI_REQUEST_TIMEOUT_MS` — Per-request timeout in milliseconds (default `30000`, clamped `5000–120000`).

## Active Model Discovery & Resilience
- `probeGroqModels()` in `server/agent/model-provider.ts` queries `GET https://api.groq.com/openai/v1/models` safely (never logging keys) to confirm whether the configured primary and fallback models are active.
- Transient failures (`429`, timeout, network) perform at most 1 bounded backoff retry before returning an honest error (and rolling back any reserved guest message slot).
- Development-only diagnostics endpoint: `GET /api/dev/agent-diagnostics?probeModels=true` (returns `404` when `NODE_ENV=production`).
- Gemini is never substituted for Groq.
