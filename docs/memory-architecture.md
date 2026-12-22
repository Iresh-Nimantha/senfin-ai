# Memory Architecture — Phase 07

The Senfin AI CDS Onboarding Assistant uses a layered, privacy-bounded memory architecture implemented under `server/memory/`:

1. **Working Memory (`working-memory.ts`)**: Ephemeral per-turn snapshot holding active intent, detected language, redacted recent user topics, active UI stage, and reference targets. Never stores hidden chain-of-thought, tokens, or OTPs.
2. **Short-Term Memory (`context-budget.ts`)**: Recent conversation messages trimmed safely within the 30% history token budget, with PII redaction applied before model assembly.
3. **Conversation Summarization (`conversation-summary.ts`)**: Incremental structured JSON summaries generated via Groq/LangChain.js and validated with Zod (`structuredSummarySchema`).
4. **Long-Term User Memory (`long-term-memory.ts`)**: Non-sensitive preference and continuity items scoped strictly to `auth.users.id`.
5. **User Preferences (`memory-privacy.ts`)**: Explicit controls for personalization opt-in/out, extraction toggle, language, concise/detailed style, explanation complexity, and suppression keys.
6. **Optional TTL Cache (`cache.ts`)**: Redis-compatible adapter (`UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN`) with bounded in-memory fallback. Invalidated immediately on logout, profile update, preference update, and memory deletion/clear.

Authoritative KYC, NIC, bank account, verification, and application records always remain in the existing shared Supabase onboarding tables — never in general AI memory.
