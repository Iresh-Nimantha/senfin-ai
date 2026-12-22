# Agent Evaluation Suite (`tests/phase06.test.ts`)

## Test Coverage Matrix
| Area | Type | Status |
| --- | --- | --- |
| 30-intent routing & multi-intent detection | Unit test | Covered |
| EN, SI, TA, mixed & Romanized Sinhala detection | Unit test | Covered |
| Prompt injection & cross-user/SQL refusal | Unit + Orchestrator test | Covered |
| Task continuity across interruptions & pronoun resolution | Unit test | Covered |
| All 39 unique tools + Zod v4 JSON Schema generation | Unit test | Covered |
| Centralized auth (staff forbidden, L0/L1/L2, wrong owner, locked app) | Unit test | Covered |
| Tool executor (unknown tool, invalid args, OCR unavailable, citations) | Unit test | Covered |
| Token-budget history trimming & PII redaction | Unit test | Covered |
| Output sanitizer (`<think>`, `<script>`, API key redaction) | Unit test | Covered |
| Strict Zod UI validation (21 allowlist) & suggestion filtering | Unit test | Covered |
| Provider error classification (`429`, `404`, `401`, timeout, abort) | Unit test | Covered |
| Persona versioning & sanitized observability ring | Unit test | Covered |
| Live Groq `/openai/v1/models` probe & SSE `/api/chat` | Live HTTP probe | Verified below in `docs/phase-06-verification.md` |
| Real DB-backed authenticated tool execution | Requires live Google session + RLS | External dependency |
