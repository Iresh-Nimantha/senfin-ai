# Memory Retrieval Strategy

`server/memory/memory-retrieval.ts` ranks and filters candidate memories deterministically via `selectRelevantMemories`:

1. **Ownership Filter**: Rejects any record whose `userId` does not match the server-verified caller.
2. **Lifecycle Filter**: Drops inactive (`isActive === false`), expired (`expiresAtIso <= now`), and suppressed keys.
3. **Sensitivity Guard**: Re-validates content via `checkSensitiveTextForMemory` before prompt inclusion.
4. **Scoring**: Combines source priority (`explicit_user` > `system_preference` > `extracted_turn` > `conversation_summary`), category importance, keyword overlap with the active message, and recency decay.
5. **Budget Enforcement**: Selects items greedily until `maxTokens` (10% of usable prompt budget) or `limit` is reached.
