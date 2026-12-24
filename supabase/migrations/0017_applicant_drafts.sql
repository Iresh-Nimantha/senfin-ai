create table public.senfin_applicant_drafts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  revision integer not null default 1 check(revision > 0),
  payload jsonb not null check(jsonb_typeof(payload)='object' and octet_length(payload::text) <= 140000),
  updated_at timestamptz not null default now()
);
alter table public.senfin_applicant_drafts enable row level security;
revoke all on public.senfin_applicant_drafts from public, anon, authenticated;
grant select,insert,update,delete on public.senfin_applicant_drafts to authenticated;
create policy private_draft_owner on public.senfin_applicant_drafts for all to authenticated
using (user_id=(select auth.uid())) with check (user_id=(select auth.uid()));
notify pgrst, 'reload schema';
