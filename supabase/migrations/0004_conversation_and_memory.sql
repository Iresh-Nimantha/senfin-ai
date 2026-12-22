-- ==============================================================================
-- Migration 0004: Persistent Conversations & Personalized Memory (REVIEW ONLY)
--
-- Reuses public.assistant_messages for message storage after verifying columns.
-- Adds senfin_conversations, senfin_conversation_summaries, and
-- senfin_memory_items with strict user_id ownership RLS.
-- ==============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.senfin_conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  application_id uuid NULL REFERENCES public.onboarding_applications(id) ON DELETE SET NULL,
  title text NOT NULL DEFAULT 'New conversation' CHECK (char_length(title) BETWEEN 1 AND 160),
  category text NOT NULL DEFAULT 'general'
    CHECK (category IN ('general', 'onboarding', 'documents', 'broker', 'support')),
  is_archived boolean NOT NULL DEFAULT false,
  archived_at timestamptz NULL,
  deleted_at timestamptz NULL,
  last_message_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_senfin_conversations_user_updated
  ON public.senfin_conversations (user_id, last_message_at DESC)
  WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS public.senfin_conversation_summaries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES public.senfin_conversations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  summary_text text NOT NULL CHECK (char_length(summary_text) <= 4000),
  summarized_through_message_id text NULL,
  model_name text NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.senfin_memory_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  memory_type text NOT NULL
    CHECK (memory_type IN ('preferred_language', 'communication_preference', 'prior_question', 'task_continuity', 'approved_preference', 'conversation_summary')),
  memory_key text NOT NULL CHECK (char_length(memory_key) BETWEEN 1 AND 120),
  content text NOT NULL CHECK (char_length(content) BETWEEN 1 AND 2000),
  source_reference text NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NULL,
  is_active boolean NOT NULL DEFAULT true,
  UNIQUE (user_id, memory_type, memory_key)
);

CREATE INDEX IF NOT EXISTS idx_senfin_memory_user_active
  ON public.senfin_memory_items (user_id, is_active, expires_at);

-- Strict owner-only RLS
ALTER TABLE public.senfin_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.senfin_conversation_summaries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.senfin_memory_items ENABLE ROW LEVEL SECURITY;

REVOKE TRUNCATE, TRIGGER, REFERENCES ON TABLE public.senfin_conversations FROM anon, authenticated;
REVOKE TRUNCATE, TRIGGER, REFERENCES ON TABLE public.senfin_conversation_summaries FROM anon, authenticated;
REVOKE TRUNCATE, TRIGGER, REFERENCES ON TABLE public.senfin_memory_items FROM anon, authenticated;
REVOKE ALL ON TABLE public.senfin_conversations FROM anon;
REVOKE ALL ON TABLE public.senfin_conversation_summaries FROM anon;
REVOKE ALL ON TABLE public.senfin_memory_items FROM anon;

CREATE POLICY conversations_owner_all ON public.senfin_conversations
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY conversation_summaries_owner_all ON public.senfin_conversation_summaries
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY memory_owner_all ON public.senfin_memory_items
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

COMMIT;
