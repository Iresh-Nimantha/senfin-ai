begin;
create table public.senfin_customer_receipts (
  user_id uuid not null references auth.users(id) on delete cascade,
  event_key text not null check(length(event_key) between 1 and 120),
  read_at timestamptz not null default now(),
  archived boolean not null default false,
  primary key(user_id,event_key)
);
alter table public.senfin_customer_receipts enable row level security;
revoke all on public.senfin_customer_receipts from public,anon,authenticated;
grant select,insert,update on public.senfin_customer_receipts to authenticated;
create policy own_receipts on public.senfin_customer_receipts for all to authenticated
  using (user_id=(select auth.uid())) with check (user_id=(select auth.uid()));

create function public.senfin_customer_reply(target uuid, body text, request_id uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  actor uuid := auth.uid();
  result uuid;
begin
  if actor is null or not exists (
    select 1 from public.onboarding_applications a
    join public.broker_application_assignments b on a.id=b.application_id
    where a.id=target and a.user_id=actor and a.broker_code='senfin'
      and b.company_code='senfin' and a.status in ('submitted','under_review','approved','rejected','in_progress')
  ) then raise exception 'Messaging unavailable'; end if;
  insert into public.broker_messages(application_id,sender_user_id,sender_kind,message_type,message_body,client_request_id)
  values(target,actor,'applicant','support',trim(body),request_id)
  on conflict(sender_user_id,client_request_id) do nothing returning id into result;
  if result is null then
    select id into strict result from public.broker_messages where sender_user_id=actor
      and client_request_id=request_id and application_id=target and message_body=trim(body);
  end if;
  return result;
end $$;
revoke all on function public.senfin_customer_reply(uuid,text,uuid) from public,anon;
grant execute on function public.senfin_customer_reply(uuid,text,uuid) to authenticated;

create function public.senfin_customer_submit(target uuid, draft_revision integer, expected_revision integer,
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
  for item in select * from jsonb_each(details) loop
    if jsonb_typeof(item.value)<>'string' or trim(item.value#>>'{}')='' then raise exception 'Invalid answer'; end if;
    if item.key='selected_broker' then continue; end if;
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
commit;
