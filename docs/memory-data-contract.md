# Memory Data Contract

Draft migrations `0004_conversation_and_memory.sql` and `0009_memory_preferences_enhancement.sql` (REVIEW ONLY — not automatically executed on production) define:

- `public.senfin_conversations` (owner-only RLS `user_id = auth.uid()`)
- `public.senfin_conversation_summaries` (adds `summary_version`, `prompt_version`, `covered_message_count`, `covered_from_message_id`, `structured_summary`, `updated_at`)
- `public.senfin_memory_items` (adds `source_conversation_id`, `source_message_id`, `source_type`, `version`, `confidence`, `last_used_at`, `suppressed_at`, and widens allowed `memory_type` values to 12 safe categories)
- `public.senfin_user_preferences` (personalization toggle, memory extraction toggle, preferred language, response style, explanation complexity, communication channel preference, `suppressed_memory_keys`)

No existing shared Senfin Admin Dashboard table is altered, renamed, dropped, or recreated.
