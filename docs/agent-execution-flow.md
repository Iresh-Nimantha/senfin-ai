# Agent Execution Flow

Every message sent to `POST /api/chat` follows this bounded server-side pipeline:

1. Receive and Zod-validate request (`chatRequestSchema`).
2. Enforce IP rate limit (`checkRateLimit`).
3. Resolve authenticated Supabase user or enforce atomic 3-message server-side guest limit (`senfin_guest_sid`).
4. Detect intent (`routeAgentIntent`), language (`en` / `si` / `ta` / `mixed`), continuation, pronoun references, and direct prompt-injection attempts.
5. Refuse direct prompt-injection / privileged-override attempts cleanly without calling the LLM or executing tools.
6. Build separated `InternalAuthorizationContext` (UUIDs, ownership, verification level, security gates) and minimized `ModelVisibleAgentContext` (no raw PII or internal IDs).
7. Update `pendingTask` without resetting active onboarding on informational side questions.
8. Trim conversation history to token budget (`trimMessagesToTokenBudget`).
9. Bind only permitted native tools (`buildGroqNativeTools`) to `ChatGroq`.
10. Stream from Groq inside a bounded loop (`AI_MAX_TOOL_ITERATIONS`, default `6`), emitting real SSE `tool_start`, `tool_end`, `token`, `ui_part`, `sources`, `suggestions`, `meta`, `done`, or `error` events.
11. Validate every tool call argument with strict Zod v4 schema, re-check authorization, enforce per-tool timeout, skip duplicate identical calls in the same turn, sanitize results, and wrap as `untrusted_tool_result: true`.
12. Strip `<think>` reasoning, redact secrets/PII, validate structured UI blocks against all 21 allowlisted Zod schemas, and filter follow-up suggestions against `allowedActions`.
13. Persist user/assistant turns into `assistant_messages` when schema & RLS allow (otherwise mark `schema_pending` / `guest_ephemeral`).
14. Record sanitized execution metadata into the observability ring buffer (never logging OTPs, keys, NICs, or raw prompts).
