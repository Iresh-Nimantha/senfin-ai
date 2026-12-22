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

ALTER TABLE public.senfin_conversations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.senfin_conversations FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.senfin_conversations TO authenticated;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='senfin_conversations' AND policyname='conversations_owner_all') THEN
    CREATE POLICY conversations_owner_all ON public.senfin_conversations
      FOR ALL TO authenticated USING (user_id = (SELECT auth.uid()))
      WITH CHECK (user_id = (SELECT auth.uid()));
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS senfin_thread_owner ON public.senfin_conversations(id,user_id);
ALTER TABLE public.assistant_messages
  ADD COLUMN IF NOT EXISTS conversation_id uuid,
  ADD COLUMN IF NOT EXISTS client_message_id text,
  ADD COLUMN IF NOT EXISTS parts jsonb,
  ADD COLUMN IF NOT EXISTS tool_references jsonb;
ALTER TABLE public.assistant_messages ADD CONSTRAINT assistant_message_thread_owner
  FOREIGN KEY (conversation_id,user_id) REFERENCES public.senfin_conversations(id,user_id);
CREATE INDEX IF NOT EXISTS assistant_thread_history ON public.assistant_messages(user_id,conversation_id,created_at);
NOTIFY pgrst, 'reload schema';
