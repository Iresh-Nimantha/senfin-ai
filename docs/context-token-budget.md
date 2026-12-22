# Context Token Budget

`server/memory/context-budget.ts` enforces deterministic prompt budgeting with Unicode-aware token estimation (~4 chars/token ASCII, ~2.2 chars/token Sinhala/Tamil):

| Layer | Share of Usable Prompt Budget | Default (6,000 total / 1,400 reserved) |
| --- | --- | --- |
| System persona & security policy (never truncated) | 15% | 690 tokens |
| Applicant & application snapshot | 15% | 690 tokens |
| Recent conversation history | 30% | 1,380 tokens |
| Conversation summary | 10% | 460 tokens |
| Long-term user memory | 10% | 460 tokens |
| Knowledge snippets & tool results | 20% | 920 tokens |

Low-relevance history and memory items are trimmed first while preserving safety instructions and the latest user turn.
