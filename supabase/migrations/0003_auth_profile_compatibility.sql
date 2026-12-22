-- ==============================================================================
-- Migration 0003: Auth & Profile Identity Separation (REVIEW ONLY)
--
-- Keeps Google display name, confirmed legal name, authenticated email,
-- entered phone, verified phone, verification method, and identity status
-- strictly separate inside public.profiles without modifying auth.users.
-- ==============================================================================

BEGIN;

DO $$
BEGIN
  IF to_regclass('public.profiles') IS NOT NULL THEN
    ALTER TABLE public.profiles
      ADD COLUMN IF NOT EXISTS oauth_display_name text,
      ADD COLUMN IF NOT EXISTS confirmed_legal_name text,
      ADD COLUMN IF NOT EXISTS entered_phone_number text,
      ADD COLUMN IF NOT EXISTS verified_phone_number text,
      ADD COLUMN IF NOT EXISTS phone_verification_method text
        CHECK (phone_verification_method IS NULL OR phone_verification_method IN ('supabase_phone_otp', 'linked_google_phone_otp', 'staff_manual_check')),
      ADD COLUMN IF NOT EXISTS phone_verified_at timestamptz,
      ADD COLUMN IF NOT EXISTS identity_verification_status text NOT NULL DEFAULT 'unverified'
        CHECK (identity_verification_status IN ('unverified', 'phone_verified', 'pending_review', 'verified', 'rejected')),
      ADD COLUMN IF NOT EXISTS preferred_language text NOT NULL DEFAULT 'en'
        CHECK (preferred_language IN ('en', 'si', 'ta'));
  END IF;
END $$;

-- Protect server-managed verification fields from client-supplied updates.
CREATE OR REPLACE FUNCTION public.senfin_protect_profile_verification_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF current_user IN ('authenticated', 'anon') AND NOT public.senfin_is_active_staff() THEN
    NEW.confirmed_legal_name := OLD.confirmed_legal_name;
    NEW.verified_phone_number := OLD.verified_phone_number;
    NEW.phone_verification_method := OLD.phone_verification_method;
    NEW.phone_verified_at := OLD.phone_verified_at;
    NEW.identity_verification_status := OLD.identity_verification_status;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.senfin_protect_profile_verification_fields() FROM PUBLIC, anon, authenticated;

DO $$
BEGIN
  IF to_regclass('public.profiles') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_senfin_protect_profile_verification ON public.profiles;
    CREATE TRIGGER trg_senfin_protect_profile_verification
      BEFORE UPDATE ON public.profiles
      FOR EACH ROW
      EXECUTE FUNCTION public.senfin_protect_profile_verification_fields();
  END IF;
END $$;

COMMIT;

-- Recovery: Drop trigger and newly added columns only if confirmed unused.
