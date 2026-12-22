# Memory Evaluation Suite

Automated unit coverage lives in `tests/phase07.test.ts` and runs alongside all prior suites via `node:test`:

- Sensitive pattern blocking (NIC old/new, bank, OTP, API key, PEP, prompt injection)
- Conversation title PII sanitization and length clamping
- Opt-out, suppression list override rules, and confidence gating
- Deduplication, exact-key versioning, and explicit preference precedence
- Controlled preference extraction (safe EN/SI/TA preferences vs sensitive drops)
- Cross-user ownership isolation, expiration, and budget trimming during retrieval
- Token budget allocation math and Sinhala/Tamil Unicode estimation
- Incremental summary trigger thresholds and redacted working memory snapshots
- Pending task revalidation and stale/completed task rejection
- Per-user cache invalidation isolation (User A cleared without affecting User B)
- Personalization adaptation and guest isolation
- Tool catalog registration check (43 unique native tools) and `schema_pending` error detection
