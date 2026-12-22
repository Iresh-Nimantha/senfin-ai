-- ==============================================================================
-- Migration 0009: Phase 07 Memory, Preferences & Summarization Enhancement
-- (REVIEW ONLY — DO NOT EXECUTE AUTOMATICALLY ON PRODUCTION SUPABASE)
--
-- Non-destructively extends the Phase 02 draft tables from 0004_conversation_and_memory.sql:
--   - Adds senfin_user_preferences (personalization toggles, response style, suppression list)
--   - Adds summary versioning, prompt version, range, and structured JSON columns
--     to senfin_conversation_summaries
--   - Adds source tracking, version, and last_used_at columns to senfin_memory_items
--   - Widens allowed memory_type check constraint for Phase 07 safe categories
-- ==============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.senfin_user_preferences (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  personalization_enabled boolean NOT NULL DEFAULT true,
  memory_extraction_enabled boolean NOT NULL DEFAULT true,
  preferred_language text NOT NULL DEFAULT 'en'
    CHECK (preferred_language IN ('en', 'si', 'ta')),
  response_style text NOT NULL DEFAULT 'concise'
    CHECK (response_style IN ('concise', 'detailed')),
  explanation_complexity text NOT NULL DEFAULT 'beginner'
    CHECK (explanation_complexity IN ('beginner', 'standard')),
  communication_channel_preference text NULL
    CHECK (communication_channel_preference IS NULL OR communication_channel_preference IN ('in_app', 'email', 'phone')),
  suppressed_memory_keys text[] NOT NULL DEFAULT '{}'::text[],
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.senfin_user_preferences ENABLE ROW LEVEL SECURITY;
REVOKE TRUNCATE, TRIGGER, REFERENCES ON TABLE public.senfin_user_preferences FROM anon, authenticated;
REVOKE ALL ON TABLE public.senfin_user_preferences FROM anon;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'senfin_user_preferences'
      AND policyname = 'user_preferences_owner_all'
  ) THEN
    CREATE POLICY user_preferences_owner_all ON public.senfin_user_preferences
      FOR ALL TO authenticated
      USING (user_id = auth.uid())
      WITH CHECK (user_id = auth.uid());
  END IF;
END $$;

-- Additive columns for structured incremental conversation summarization
ALTER TABLE public.senfin_conversation_summaries
  ADD COLUMN IF NOT EXISTS summary_version integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS prompt_version text NOT NULL DEFAULT 'sum-v1',
  ADD COLUMN IF NOT EXISTS covered_message_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS covered_from_message_id text NULL,
  ADD COLUMN IF NOT EXISTS structured_summary jsonb NULL,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

CREATE INDEX IF NOT EXISTS idx_senfin_conv_summaries_user_conv
  ON public.senfin_conversation_summaries (user_id, conversation_id, summary_version DESC);

-- Additive columns for source tracking, versioning, and retrieval freshness
ALTER TABLE public.senfin_memory_items
  ADD COLUMN IF NOT EXISTS source_conversation_id uuid NULL
    REFERENCES public.senfin_conversations(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS source_message_id text NULL,
  ADD COLUMN IF NOT EXISTS source_type text NOT NULL DEFAULT 'explicit_user'
    CHECK (source_type IN ('explicit_user', 'extracted_turn', 'conversation_summary', 'system_preference')),
  ADD COLUMN IF NOT EXISTS version integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS confidence numeric(3,2) NULL
    CHECK (confidence IS NULL OR (confidence >= 0 AND confidence <= 1)),
  ADD COLUMN IF NOT EXISTS last_used_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS suppressed_at timestamptz NULL;

-- Expand allowed non-sensitive memory categories safely (keeps existing 0004 values valid)
ALTER TABLE public.senfin_memory_items
  DROP CONSTRAINT IF EXISTS senfin_memory_items_memory_type_check;

ALTER TABLE public.senfin_memory_items
  ADD CONSTRAINT senfin_memory_items_memory_type_check
  CHECK (memory_type IN (
    'preferred_language',
    'communication_preference',
    'response_style',
    'onboarding_familiarity',
    'topic_interest',
    'prior_question',
    'pending_task_ref',
    'task_continuity',
    'approved_preference',
    'conversation_summary',
    'ui_preference',
    'broker_comm_preference'
  ));

-- Full-text helper index for fast owner-scoped conversation search
CREATE INDEX IF NOT EXISTS idx_senfin_conversations_title_search
  ON public.senfin_conversations
  USING gin (to_tsvector('english', title))
  WHERE deleted_at IS NULL;

COMMIT;
