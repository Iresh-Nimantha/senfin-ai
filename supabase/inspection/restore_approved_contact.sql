-- Restore only supported contact details. Never rewrite the submitted snapshot or the handover.
DO $restore$
DECLARE
  restored integer;
BEGIN
  INSERT INTO public.senfin_contact_supplements
    (application_id, approved_revision, email_address, correspondence_address_line1, correspondence_city)
  SELECT b.id, a.revision, trim(u.email), a.answers->>'residential_address_line1', a.answers->>'residential_city'
    FROM public.application_details a
    JOIN public.onboarding_applications b ON b.id=a.application_id AND b.user_id=a.user_id
    JOIN auth.users u ON u.id=b.user_id
    JOIN public.senfin_handover_queue h ON h.application_id=b.id
    JOIN public.senfin_review_resolutions r ON r.request_id=h.request_id AND r.application_id=b.id
    JOIN public.senfin_applicant_drafts f ON f.user_id=b.user_id
    WHERE b.status='approved' AND b.broker_code='senfin' AND h.delivery_status='awaiting_delivery'
      AND h.delivered_at IS NULL AND h.snapshot_hash=r.snapshot_hash
      AND a.revision=1 AND f.revision=91
      AND a.answers->>'communication_method'='Email'
      AND a.answers->>'correspondence_same_as_residential'='same'
      AND u.email_confirmed_at<=b.submitted_at AND coalesce(u.email_change,'')=''
      AND NOT (a.answers ?| array['email_address','correspondence_city','correspondence_address_line1'])
      AND a.answers->>'residential_city'=f.payload->'residential_city'->>'value'
      AND a.answers->>'residential_address_line1'=f.payload->'residential_address_line1'->>'value'
      AND (SELECT count(*) FROM public.category_confirmations c WHERE c.application_id=b.id
        AND c.user_id=b.user_id AND c.field_snapshot_hash=encode(sha256(convert_to(c.category||':'||a.answers::text,'UTF8')),'hex'))=4
      AND NOT EXISTS (SELECT FROM public.senfin_correction_scopes s WHERE s.application_id=b.id AND s.active)
    FOR UPDATE OF b,a,h;
  GET DIAGNOSTICS restored = ROW_COUNT;
  IF restored<>1 THEN RAISE EXCEPTION 'Expected one matching approved record. Check evidence before retrying.'; END IF;
END $restore$;
