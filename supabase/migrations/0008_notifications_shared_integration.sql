-- ==============================================================================
-- Migration 0008: Applicant Notifications & Read Receipts (REVIEW ONLY)
--
-- Adds user-scoped senfin_notifications without duplicating broker_messages.
-- Staff communications continue to live in public.broker_messages.
-- ==============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.senfin_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  application_id uuid NULL REFERENCES public.onboarding_applications(id) ON DELETE SET NULL,
  kind text NOT NULL
    CHECK (kind IN ('security', 'system', 'onboarding', 'staff_message', 'decision_update')),
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 160),
  body text NOT NULL CHECK (char_length(body) <= 1000),
  source_ref text NULL,
  read_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_senfin_notifications_user_unread
  ON public.senfin_notifications (user_id, created_at DESC)
  WHERE read_at IS NULL;

ALTER TABLE public.senfin_notifications ENABLE ROW LEVEL SECURITY;
REVOKE TRUNCATE, TRIGGER, REFERENCES ON TABLE public.senfin_notifications FROM anon, authenticated;
REVOKE ALL ON TABLE public.senfin_notifications FROM anon;

CREATE POLICY notifications_select_own ON public.senfin_notifications
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY notifications_mark_read_own ON public.senfin_notifications
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

COMMIT;
