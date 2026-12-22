-- ============================================================================
-- Senfin AI CDS Onboarding Assistant — Phase 16 Review-Only Migration Draft
-- FILE: supabase/migrations/0014_communication_notifications_realtime_review.sql
-- STATUS: NOT EXECUTED — REQUIRES DBA, SECURITY, & ADMIN DASHBOARD REVIEW
-- ============================================================================
-- Reconciliation Checklist (read-only audit required BEFORE applying):
--   Tables:
--     - public.profiles, public.onboarding_applications, public.application_details
--     - public.broker_companies, public.broker_branches, public.broker_application_assignments
--     - public.investment_advisers, public.broker_messages, public.broker_admin_events
--     - public.broker_decision_requests, public.admin_profiles, public.admin_roles
--     - public.admin_permissions, public.admin_user_roles, public.admin_role_permissions
--     - public.assistant_messages, public.senfin_audit_events
--   Authorization Functions (audit SECURITY DEFINER, search_path, EXECUTE grants):
--     - public.broker_can_access
--     - public.broker_has_permission
--     - public.broker_owns_application
--     - public.get_my_broker_information
--     - public.is_senfin_reviewer
--   IMPORTANT:
--     Inspect `broker_messages.application_id` FK. Previously identified FK references
--     `broker_application_assignments`. Do NOT fabricate assignments just to send messages;
--     if pre-assignment messaging is approved, migrate the FK safely to
--     `public.onboarding_applications(id)` after DBA reconciliation.
-- ============================================================================

-- 1. Proposed recipient-level read state table (preserves existing broker_messages.read_at)
CREATE TABLE IF NOT EXISTS public.broker_message_reads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id uuid NOT NULL REFERENCES public.broker_messages(id) ON DELETE CASCADE,
  reader_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  reader_kind text NOT NULL CHECK (reader_kind IN ('applicant', 'staff')),
  read_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (message_id, reader_user_id)
);

-- 2. Proposed additive persistent notification table (aligned with Phase 02 draft name)
CREATE TABLE IF NOT EXISTS public.senfin_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  application_id uuid REFERENCES public.onboarding_applications(id) ON DELETE SET NULL,
  notification_type text NOT NULL,
  event_id text NOT NULL,
  title_key text NOT NULL,
  message_key text NOT NULL,
  message_parameters jsonb NOT NULL DEFAULT '{}'::jsonb,
  related_entity_type text NOT NULL
    CHECK (related_entity_type IN ('application', 'broker_message', 'assignment', 'document', 'correction_request')),
  related_entity_id text NOT NULL,
  action_type text NOT NULL
    CHECK (action_type IN ('open_application_status', 'open_messages', 'open_adviser', 'open_documents', 'open_correction_request', 'none')),
  priority text NOT NULL DEFAULT 'normal'
    CHECK (priority IN ('informational', 'normal', 'action_required', 'urgent')),
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz,
  archived_at timestamptz,
  UNIQUE (event_id, recipient_user_id)
);

CREATE INDEX IF NOT EXISTS idx_senfin_notifications_recipient_created
  ON public.senfin_notifications (recipient_user_id, created_at DESC)
  WHERE archived_at IS NULL;

-- 3. Proposed applicant notification preferences table
CREATE TABLE IF NOT EXISTS public.senfin_notification_preferences (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  in_app_enabled boolean NOT NULL DEFAULT true CHECK (in_app_enabled = true),
  email_enabled boolean NOT NULL DEFAULT false,
  sms_enabled boolean NOT NULL DEFAULT false,
  browser_push_enabled boolean NOT NULL DEFAULT false,
  optional_announcements_enabled boolean NOT NULL DEFAULT false,
  preferred_language text NOT NULL DEFAULT 'en' CHECK (preferred_language IN ('en', 'si', 'ta')),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 4. Proposed additive columns on broker_messages (reconcile against live CHECK constraints first)
-- ALTER TABLE public.broker_messages
--   ADD COLUMN IF NOT EXISTS reply_to_message_id uuid REFERENCES public.broker_messages(id) ON DELETE SET NULL,
--   ADD COLUMN IF NOT EXISTS attachment_references jsonb NOT NULL DEFAULT '[]'::jsonb,
--   ADD COLUMN IF NOT EXISTS related_entity_reference text;
-- CREATE UNIQUE INDEX IF NOT EXISTS uq_broker_messages_idempotency
--   ON public.broker_messages (application_id, sender_user_id, client_request_id)
--   WHERE client_request_id IS NOT NULL;

-- 5. Enable Row Level Security (ACTIVE — least-privilege, Realtime-safe)
ALTER TABLE public.broker_message_reads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.senfin_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.senfin_notification_preferences ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE
  public.broker_message_reads,
  public.senfin_notifications,
  public.senfin_notification_preferences
  FROM PUBLIC, anon;

REVOKE TRUNCATE, TRIGGER, REFERENCES ON TABLE
  public.broker_message_reads,
  public.senfin_notifications,
  public.senfin_notification_preferences
  FROM authenticated;

REVOKE INSERT, UPDATE, DELETE ON TABLE
  public.broker_message_reads,
  public.senfin_notifications
  FROM authenticated;

GRANT SELECT ON TABLE
  public.broker_message_reads,
  public.senfin_notifications
  TO authenticated;

-- Preferences: owner can read and update non-mandatory delivery preferences (in_app_enabled enforced CHECK=true)
GRANT SELECT, INSERT, UPDATE ON TABLE public.senfin_notification_preferences TO authenticated;

DROP POLICY IF EXISTS broker_message_reads_self_read ON public.broker_message_reads;
CREATE POLICY broker_message_reads_self_read ON public.broker_message_reads
  FOR SELECT TO authenticated
  USING (reader_user_id = auth.uid());

DROP POLICY IF EXISTS senfin_notifications_recipient_read ON public.senfin_notifications;
CREATE POLICY senfin_notifications_recipient_read ON public.senfin_notifications
  FOR SELECT TO authenticated
  USING (recipient_user_id = auth.uid());

DROP POLICY IF EXISTS senfin_notification_prefs_owner_read ON public.senfin_notification_preferences;
CREATE POLICY senfin_notification_prefs_owner_read ON public.senfin_notification_preferences
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS senfin_notification_prefs_owner_insert ON public.senfin_notification_preferences;
CREATE POLICY senfin_notification_prefs_owner_insert ON public.senfin_notification_preferences
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND in_app_enabled = true);

DROP POLICY IF EXISTS senfin_notification_prefs_owner_update ON public.senfin_notification_preferences;
CREATE POLICY senfin_notification_prefs_owner_update ON public.senfin_notification_preferences
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid() AND in_app_enabled = true);

-- Realtime & staff audit checklist (DBA sign-off required before enabling):
-- 1. Never add unrestricted public broadcast channels containing KYC data.
-- 2. Add only authorized RLS-protected tables to `supabase_realtime` publication after audit:
--    ALTER PUBLICATION supabase_realtime ADD TABLE public.senfin_notifications;
-- 3. Audit `broker_messages` SELECT policy so applicants read ONLY their own application messages
--    and staff require active admin_profiles + broker_can_access(application_id).
