-- Contact corrections are distinct from the approved answer snapshot and its handover hash.
CREATE TABLE public.senfin_contact_supplements (
  application_id uuid PRIMARY KEY REFERENCES public.onboarding_applications(id),
  approved_revision integer NOT NULL,
  email_address text NOT NULL CHECK (email_address ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'),
  correspondence_address_line1 text NOT NULL CHECK (trim(correspondence_address_line1) <> ''),
  correspondence_city text NOT NULL CHECK (trim(correspondence_city) <> ''),
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.senfin_contact_supplements ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.senfin_contact_supplements FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.senfin_contact_supplements TO authenticated;
CREATE POLICY contact_supplement_reviewer ON public.senfin_contact_supplements
  FOR SELECT TO authenticated USING (
    public.broker_can_access(application_id,'broker.applications') AND
    public.broker_can_access(application_id,'broker.review') AND
    EXISTS (SELECT 1 FROM public.onboarding_applications a
      WHERE a.id=application_id AND a.broker_code='senfin' AND a.status='approved')
  );
NOTIFY pgrst,'reload schema';
