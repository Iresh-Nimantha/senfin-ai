# Conversation & Personalized Memory Schema

See reviewed migration: [`supabase/migrations/0004_conversation_and_memory.sql`](../supabase/migrations/0004_conversation_and_memory.sql).

## Persistent Conversations

Reuses `public.assistant_messages` for message rows while adding:

- **`senfin_conversations`**: `id`, `user_id`, `application_id`, `title`, `category`, `is_archived`, `archived_at`, `deleted_at`, `last_message_at`, `created_at`, `updated_at`.
  - Supports multiple conversations per user, rename, archive, soft-delete per retention policy, and search.
- **`senfin_conversation_summaries`**: `id`, `conversation_id`, `user_id`, `summary_text`, `summarized_through_message_id`, `model_name`, `created_at`.

Guest conversations use expiring client/anonymous sessions and must never store sensitive applicant PII. After authentication, non-sensitive guest messages may be migrated into a user-owned `senfin_conversations` thread.

## Personalized Memory (`senfin_memory_items`)

Logical schema: `id`, `user_id`, `memory_type`, `memory_key`, `content`, `source_reference`, `created_at`, `updated_at`, `expires_at`, `is_active`.

Allowed memory types:
- `preferred_language`
- `communication_preference`
- `prior_question`
- `task_continuity`
- `approved_preference`
- `conversation_summary`

### Strict Memory Safety Guardrails

Enforced via `src/lib/memory/policy.ts`:
- Authoritative application details are **never** duplicated into general memory.
- Raw NIC numbers (old & new formats), bank account numbers, OTP codes, and base64 identity images are rejected.
- All queries and deletions are strictly scoped by `auth.uid() = user_id`.
