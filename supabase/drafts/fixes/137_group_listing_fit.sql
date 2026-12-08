-- Draft 137 (Dec 7 2026, apartment fit): members-only store for the group's every-member apartment fit.
-- Written only by match-groups-to-listings v24 (service role). Readable only by ACTIVE members of that group.
-- Hosts have NO policy here (unlike group_listing_matches, which hosts can read), so a host never sees the fit or its reason.
-- Contents: one aggregate 0-100 number (the lowest member's fit), a yes/no, a reason that names nobody, and a count.
-- No budgets, commutes, minutes, or any personal/protected trait are stored. No AI.
create table if not exists public.group_listing_fit (
  group_id uuid not null references public.groups(id) on delete cascade,
  listing_id uuid not null references public.listings(id) on delete cascade,
  fit_score smallint not null check (fit_score between 0 and 100),
  works_for_everyone boolean not null default false,
  reason text check (reason is null or length(reason) <= 120),
  members_scored smallint not null default 0,
  updated_at timestamptz not null default now(),
  primary key (group_id, listing_id)
);
create index if not exists group_listing_fit_listing_idx on public.group_listing_fit (listing_id);

alter table public.group_listing_fit enable row level security;

revoke all on public.group_listing_fit from anon, authenticated;
grant select on public.group_listing_fit to authenticated;
grant all on public.group_listing_fit to service_role;

drop policy if exists "Active group members read their group's fit" on public.group_listing_fit;
create policy "Active group members read their group's fit" on public.group_listing_fit
  for select to authenticated
  using (exists (
    select 1 from public.group_members gm
    where gm.group_id = group_listing_fit.group_id
      and gm.user_id = (select auth.uid())
      and coalesce(gm.status, 'active') = 'active'
  ));

comment on table public.group_listing_fit is 'Draft 137: every-member apartment fit per group/listing (lowest member fit). Members-only; hosts cannot read. Written by match-groups-to-listings v24.';
