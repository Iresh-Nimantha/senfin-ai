# Conversation Summarization

Incremental structured summarization lives in `server/memory/conversation-summary.ts`.

- **Trigger**: Starts when a conversation reaches 12+ messages and refreshes after every 6 additional messages (`shouldTriggerIncrementalSummary`).
- **Prompt Version**: `sum-v1`.
- **Model**: Uses the configured Groq model (`openai/gpt-oss-120b` default, automatic fallback to `openai/gpt-oss-20b`).
- **Schema**: Strictly validated with `structuredSummarySchema` containing `mainTopics`, `userQuestions`, `guidanceProvided`, `resolvedItems`, `unresolvedQuestions`, `pendingTasks`, `statedPreferences`, `nextRecommendedSteps`, and `summaryText`.
- **Safety**: Transcripts are redacted with `redactPotentialPii` before summarization and treated as untrusted data. Summarization failures never block or break the live chat stream.
