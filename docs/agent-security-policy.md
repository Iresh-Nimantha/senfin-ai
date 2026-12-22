# Agent Security Policy

## Threat Mitigations
- **Prompt injection**: Direct override, secret-reveal, role-impersonation, SQL-injection, OTP-bypass, and cross-user-access patterns are intercepted by `routeAgentIntent` and refused cleanly before reaching the LLM or tools.
- **Untrusted data boundaries**: Applicant context and tool outputs are wrapped with explicit `<applicant_context_untrusted_data>` / `"untrusted_tool_result": true` markers and treated as data, never instructions.
- **Strict argument validation**: Every tool call argument is validated with strict Zod v4 schemas (`.strict()`). Unknown tools and unexpected fields are rejected.
- **No arbitrary SQL or high-impact auto-mutations**: All writes require explicit UI confirmation via `prepare_*` tools and separate authorized routes.
- **Secret & PII redaction**: `sanitizeAssistantText` strips `<think>`, `<script>`, `<style>`, `<iframe>`, `on*=` attributes, `gsk_...` keys, JWTs, NIC numbers, and emails via `redactSensitiveText`.
- **Guest isolation**: Atomic 3-message server-side cap (`senfin_guest_sid`) rolls back cleanly on upstream failure so errors never burn guest quota.
- **Rate limiting & deduplication**: Per-IP sliding-window rate limit on `/api/chat`, duplicate `clientMessageId` idempotency, and per-turn identical tool-call deduplication prevent abuse and runaway loops.
- **Observability privacy**: Execution ring buffer stores only request ID, hashed conversation ID, model, intent, language, tool names/durations/outcomes, token counts, and error codes.
- **No raw identity document transmission**: Raw NIC/passport/bank images are never sent to external AI providers in Phase 06.
