-- ==============================================================================
-- Migration 0007: Configurable Registration Field Registry (REVIEW ONLY)
--
-- Stores versioned field metadata across EN/SI/TA labels, requirement status,
-- evidence sources, sensitivity classification, and explicit confirmation rules.
-- ==============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.registration_field_registry (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  field_key text NOT NULL,
  category text NOT NULL
    CHECK (category IN (
      'personal', 'contact', 'residential_address', 'correspondence_address',
      'bank', 'employment', 'financial', 'tax_tin', 'compliance',
      'broker_adviser', 'consent'
    )),
  label_en text NOT NULL,
  label_si text NOT NULL,
  label_ta text NOT NULL,
  data_type text NOT NULL
    CHECK (data_type IN ('text', 'date', 'email', 'phone', 'select', 'boolean', 'currency', 'identifier')),
  requirement_status text NOT NULL
    CHECK (requirement_status IN ('required_official', 'conditional_official', 'optional', 'pending_confirmation')),
  approved_evidence_sources text[] NOT NULL DEFAULT ARRAY[]::text[],
  validation_rule jsonb NOT NULL DEFAULT '{}'::jsonb,
  default_suggestion_rule text NULL,
  is_editable boolean NOT NULL DEFAULT true,
  requires_explicit_confirmation boolean NOT NULL DEFAULT true,
  sensitivity text NOT NULL
    CHECK (sensitivity IN ('public', 'internal', 'pii', 'restricted_financial', 'restricted_identity')),
  rule_version text NOT NULL DEFAULT '2026.1',
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (field_key, rule_version)
);

ALTER TABLE public.registration_field_registry ENABLE ROW LEVEL SECURITY;
REVOKE TRUNCATE, TRIGGER, REFERENCES ON TABLE public.registration_field_registry FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.registration_field_registry FROM anon, authenticated;

CREATE POLICY field_registry_read_active ON public.registration_field_registry
  FOR SELECT TO authenticated
  USING (is_active = true);

COMMIT;
