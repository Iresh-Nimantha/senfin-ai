-- Preserve the transaction and document checks from 0018. Verify the deployed baseline before replacement.
DO $guard$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_proc WHERE oid='public.senfin_customer_submit(uuid,integer,integer,jsonb,uuid[],text)'::regprocedure
    AND md5(prosrc)='5e9c4e064f489003155b7aa9f3cf5535') THEN
    RAISE EXCEPTION 'Review the current submission function before applying this migration';
  END IF;
END $guard$;
create or replace function public.senfin_customer_submit(target uuid, draft_revision integer, expected_revision integer,
  details jsonb, document_ids uuid[], consent_version text)
returns integer language plpgsql security definer set search_path='' as $$
declare
  actor uuid := auth.uid();
  application public.onboarding_applications%rowtype;
  saved public.application_details%rowtype;
  draft jsonb;
  required_keys text[] := array['nic_number','full_name','date_of_birth','gender','nationality',
    'bank_name','branch_code','account_number','account_type','employment_status','occupation',
    'source_of_funds','investment_profile','is_pep','fatca_crs_obligations','residential_address_line1',
    'residential_city','matches_nic_address','existing_cds','personal_account','residency','tin_available'];
  category_name text;
  item record;
  field_name text;
  answer text;
begin
  if actor is null or consent_version is distinct from 'senfin-review-v1'
    or not exists(select 1 from auth.users where id=actor and email_confirmed_at is not null)
    or jsonb_typeof(details) is distinct from 'object' or octet_length(details::text)>20000
    or details->>'selected_broker' is distinct from 'Senfin Securities Limited'
    or details->>'residency' is distinct from 'Resident' or details->>'personal_account' is distinct from 'Yes'
    or details->>'existing_cds' is distinct from 'No'
    or details->>'is_pep' is distinct from 'no' or details->>'fatca_crs_obligations' not in ('yes','no')
    or details->>'tin_available' not in ('Yes','No') or details->>'matches_nic_address' not in ('Yes','No')
    or details->>'nic_number' !~ '^([0-9]{9}[VX]|[0-9]{12})$'
    or details->>'account_number' !~ '^[0-9]{8,30}$' or details->>'branch_code' !~ '^[0-9]{2,8}$'
    or details->>'date_of_birth' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
    or (details->>'date_of_birth')::date >= current_date
    or length(details->>'source_of_funds')<5 then raise exception 'Check application details'; end if;
  required_keys := required_keys || array['email_address','communication_method','account_holder_name',
    'correspondence_same_as_residential','correspondence_address_line1','correspondence_city','tax_residency_outside_sl'];
  if details->>'email_address' is distinct from (
    select trim(email) from auth.users where id=actor and email_confirmed_at is not null
  ) or details->>'email_address' !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
    or details->>'communication_method' !~* '^(e-?mail|post(al)?|sms|phone|mobile)$'
    or details->>'correspondence_same_as_residential' not in ('same','different')
    then raise exception 'Check contact details'; end if;
  if details ? 'mobile_number' then
    if details ? 'verified_phone_number' or replace(replace(details->>'mobile_number',' ',''),'-','') !~ '^(\+94|0)7[0-9]{8}$'
      then raise exception 'Check mobile number'; end if;
    required_keys:=array_append(required_keys,'mobile_number');
  else
    required_keys:=array_append(required_keys,'verified_phone_number');
    if details->>'verified_phone_number' is distinct from (
      select '+'||ltrim(phone,'+') from auth.users where id=actor and phone_confirmed_at is not null
    ) or details->>'verified_phone_number' !~ '^\+947[0-9]{8}$' then raise exception 'Check verified phone'; end if;
  end if;
  if details->>'employment_status'='employed' then required_keys:=array_append(required_keys,'employer_name'); end if;
  if details->>'employment_status'='self_employed' then required_keys:=array_append(required_keys,'business_name'); end if;
  if details->>'applicant_category'='resident_individual' then
    required_keys:=required_keys || array['title','initials','names_denoted_by_initials','surname','premises_status',
      'expected_annual_investment','investment_strategy','connected_business_activities','fatca_us_person',
      'dual_citizenship','litigation_disclosure'];
    if details->>'dual_citizenship'='Yes' then
      required_keys:=required_keys || array['dual_citizenship_country','dual_citizenship_passport_number'];
    end if;
  end if;
  if details->>'tax_residency_outside_sl'='yes' then required_keys:=array_append(required_keys,'foreign_tax_jurisdiction'); end if;
  if details->>'tin_available'='Yes' then required_keys:=array_append(required_keys,'tin_number'); end if;
  if details->>'fatca_crs_obligations'='yes' then required_keys:=array_append(required_keys,'tax_residence'); end if;
  if exists (select from unnest(required_keys) k where coalesce(trim(details->>k),'')='') then
    raise exception 'Required answers missing';
  end if;
  select * into strict application from public.onboarding_applications
    where id=target and user_id=actor and broker_code='senfin' for update;
  select * into saved from public.application_details where application_id=target and user_id=actor;
  if application.status='submitted' and saved.answers=details and saved.revision=expected_revision+1 then
    return saved.revision;
  end if;
  if application.status not in ('draft','in_progress','ready_for_review')
    or coalesce(saved.revision,0) is distinct from expected_revision then raise exception 'Application changed'; end if;
  select payload into strict draft from public.senfin_applicant_drafts
    where user_id=actor and revision=draft_revision for update;
  if draft->'applicant_category'->>'value' is distinct from details->>'applicant_category'
    or coalesce(details->>'applicant_category','resident_individual') <> 'resident_individual'
    then raise exception 'Check applicant category'; end if;
  if details->>'correspondence_same_as_residential'='same' then
    foreach field_name in array array['address_line1','address_line2','address_line3','city','postal_code','district','country'] loop
      if details->>('correspondence_'||field_name) is distinct from
        details->>(case when field_name in ('district','country') then field_name else 'residential_'||field_name end)
        then raise exception 'Correspondence address differs'; end if;
    end loop;
  end if;
  for item in select * from jsonb_each(details) loop
    if jsonb_typeof(item.value)<>'string' or trim(item.value#>>'{}')='' then raise exception 'Invalid answer'; end if;
    if item.key in ('selected_broker','email_address','verified_phone_number') then continue; end if;
    if details->>'correspondence_same_as_residential'='same' and item.key in
      ('correspondence_address_line1','correspondence_address_line2','correspondence_address_line3',
       'correspondence_city','correspondence_postal_code','correspondence_district','correspondence_country')
      then continue; end if;
    field_name:=case item.key when 'full_name' then 'full_legal_name' when 'account_number' then 'dividend_bank_account'
      when 'investment_profile' then 'investment_objective' when 'is_pep' then 'pep_declaration' else item.key end;
    if field_name='occupation' and draft->field_name is null and details->>'employment_status' in ('student','retired','unemployed')
      then field_name:='employment_status'; end if;
    answer:=trim(draft->field_name->>'value');
    if field_name='dividend_bank_account' and length(answer)=15 and draft->'applicant_category'->>'value'='resident_individual'
      then answer:=substr(answer,4); end if;
    if answer is distinct from item.value#>>'{}' or draft->field_name->>'confirmed' is distinct from 'true'
      or draft->field_name ? 'conflict' or draft->field_name->>'rejected'='true'
      or draft->field_name->>'supersededEvidence'='true' then raise exception 'Unconfirmed answer'; end if;
  end loop;
  perform 1 from public.senfin_documents where application_id=target for update;
  if document_ids is null or document_ids is distinct from (
    select array_agg(d.id order by d.id) from public.senfin_documents d
    where d.application_id=target and d.status<>'rejected'
  ) or exists (
    select from public.senfin_documents d where d.id=any(document_ids) and
    (d.owner_user_id<>actor or d.status not in ('uploaded','queued','processed')
      or d.storage_bucket<>'cds-private-documents' or split_part(d.storage_path,'/',1)<>actor::text
      or not exists(select from storage.objects o where o.bucket_id=d.storage_bucket and o.name=d.storage_path))
  ) or not (array['nic_front','nic_back','bank_proof','selfie'] <@
    array(select document_type from public.senfin_documents where id=any(document_ids)))
    or (details->>'matches_nic_address'='No' and not exists(
      select from public.senfin_documents where id=any(document_ids) and document_type='address_proof'))
    then raise exception 'Document set changed'; end if;
  insert into public.application_details(application_id,user_id,answers,revision)
    values(target,actor,details,expected_revision+1)
    on conflict(application_id) do update set answers=excluded.answers,revision=excluded.revision;
  foreach category_name in array array['personal_residential','bank','employment_financial','compliance'] loop
    insert into public.category_confirmations(application_id,user_id,category,field_snapshot_hash)
      values(target,actor,category_name,encode(sha256(convert_to(category_name||':'||details::text,'UTF8')),'hex'))
      on conflict(application_id,category) do update set field_snapshot_hash=excluded.field_snapshot_hash,confirmed_at=now();
  end loop;
  insert into public.senfin_consents(application_id,user_id,consent_key,accepted,text_version,accepted_at)
    select target,actor,k,true,consent_version,now() from unnest(array['broker_review','information_accuracy_declaration',
      'privacy_data_processing_notice','cds_application_declaration']) k
    on conflict(application_id,consent_key) do update set accepted=true,text_version=excluded.text_version,accepted_at=now();
  update public.onboarding_applications set status='submitted',current_stage='review',submitted_at=now(),
    updated_at=now(),last_activity_at=now() where id=target;
  return expected_revision+1;
end $$;
revoke all on function public.senfin_customer_submit(uuid,integer,integer,jsonb,uuid[],text) from public,anon;
grant execute on function public.senfin_customer_submit(uuid,integer,integer,jsonb,uuid[],text) to authenticated;
notify pgrst,'reload schema';
