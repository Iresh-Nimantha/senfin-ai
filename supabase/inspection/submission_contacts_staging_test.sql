DO $test$
DECLARE
  base_revision integer;
  actor uuid;
  app uuid;
  docs uuid[];
  contact text;
  supplied jsonb;
  draft jsonb;
  saved jsonb;
  rev integer;
  missing text;
BEGIN
  SELECT a.user_id,a.id,u.email,f.revision INTO STRICT actor,app,contact,base_revision
    FROM public.onboarding_applications a
    JOIN public.senfin_applicant_drafts f ON f.user_id=a.user_id
    JOIN auth.users u ON u.id=a.user_id
    WHERE a.status='draft' AND f.payload->'full_legal_name'->>'value'='Test Applicant'
      AND f.payload->'nic_number'->>'value'='199000100001' AND a.broker_code='senfin';
  SELECT array_agg(id ORDER BY id) INTO docs FROM public.senfin_documents WHERE application_id=app AND status<>'rejected'
    AND original_filename LIKE 'TEST-26-%';
  IF cardinality(docs) IS DISTINCT FROM 5 THEN RAISE EXCEPTION 'Missing staging fixtures'; END IF;
  supplied:='{"selected_broker":"Senfin Securities Limited","applicant_category":"resident_individual","title":"Mr","surname":"Applicant","initials":"T","names_denoted_by_initials":"Test","premises_status":"Rented","expected_annual_investment":"50000","investment_strategy":"Buy and hold","connected_business_activities":"None","fatca_us_person":"No","dual_citizenship":"No","litigation_disclosure":"No","residency":"Resident","personal_account":"Yes","existing_cds":"No","matches_nic_address":"Yes","tin_available":"No","full_name":"Test Applicant","nic_number":"199000100001","date_of_birth":"1990-01-01","residential_address_line1":"12 First Road","residential_city":"Negombo","correspondence_same_as_residential":"same","bank_name":"TEST BANK","bank_branch":"Central","account_holder_name":"Test Applicant","account_number":"001234567812","employment_status":"employed","occupation":"Teacher","employer_name":"QA Labs","source_of_funds":"Savings","tax_residency_outside_sl":"no","is_pep":"no","gender":"male","nationality":"Sri Lankan","branch_code":"001","account_type":"Savings","investment_profile":"Long-term savings","fatca_crs_obligations":"no","communication_method":"E-mail","mobile_number":"0771234567"}'::jsonb;
  SELECT jsonb_object_agg(case key when 'full_name' then 'full_legal_name' when 'account_number' then 'dividend_bank_account'
    when 'investment_profile' then 'investment_objective' when 'is_pep' then 'pep_declaration' else key end,
    jsonb_build_object('value',value,'original',value,'confirmed',true,'source','Synthetic test'))
    INTO draft FROM jsonb_each_text(supplied);
  supplied:=supplied||jsonb_build_object('email_address',contact,'correspondence_address_line1','12 First Road','correspondence_city','Negombo');
  SELECT coalesce(max(revision),0) INTO rev FROM public.application_details WHERE application_id=app;
  BEGIN
    UPDATE public.senfin_applicant_drafts SET payload=draft,revision=base_revision+1 WHERE user_id=actor AND revision=base_revision;
    IF NOT FOUND THEN RAISE EXCEPTION 'Stale staging fixture'; END IF;
    PERFORM set_config('request.jwt.claim.sub',actor::text,true);
    SET LOCAL ROLE authenticated;
    FOREACH missing IN ARRAY ARRAY['email_address','communication_method','mobile_number','employer_name','account_holder_name','correspondence_city','investment_strategy'] LOOP
      BEGIN
        PERFORM public.senfin_customer_submit(app,base_revision+1,rev,supplied-missing,docs,'senfin-review-v1');
        RAISE EXCEPTION 'Unexpected success with missing %',missing;
      EXCEPTION WHEN raise_exception THEN
        IF SQLERRM NOT IN ('Required answers missing','Check contact details','Check verified phone') THEN RAISE; END IF;
      END;
    END LOOP;
    BEGIN
      PERFORM public.senfin_customer_submit(app,base_revision+1,rev,supplied||'{"email_address":"wrong@example.com"}',docs,'senfin-review-v1');
      RAISE EXCEPTION 'Unexpected email substitution';
    EXCEPTION WHEN raise_exception THEN
      IF SQLERRM <> 'Check contact details' THEN RAISE; END IF;
    END;
    PERFORM public.senfin_customer_submit(app,base_revision+1,rev,supplied,docs,'senfin-review-v1');
    SELECT answers INTO STRICT saved FROM public.application_details WHERE application_id=app;
    IF saved IS DISTINCT FROM supplied THEN RAISE EXCEPTION 'Incomplete readback'; END IF;
    RAISE SQLSTATE 'P2222' USING MESSAGE='Rollback synthetic review';
  EXCEPTION WHEN SQLSTATE 'P2222' THEN NULL;
  END;
  IF NOT EXISTS(SELECT FROM public.onboarding_applications WHERE id=app AND status='draft') THEN RAISE EXCEPTION 'Rollback failed'; END IF;
END $test$;
SELECT 'verified and rolled back' AS result;
