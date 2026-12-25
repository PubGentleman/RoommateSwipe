-- STATUS CORRECTION (Dec 25 2026, CTO-120): this change IS LIVE in production (lnjupgvvsbdooomvdjho).
-- The older "NOT APPLIED" / "PROPOSED" wording below is historical. Do NOT re-run it against production.
-- See supabase/migrations/README.md.
-- =====================================================================================================================
-- Draft 193: host-to-renter matching gaps (Errol approved the build Dec 15 2026). PROPOSED, NOT APPLIED.
-- Branch matching-gaps-1215. Rollback: 193_matching_gaps_rollback.sql
-- Local stub test (never production): supabase/drafts/193_local_test/run_local_test.sql
--
-- 1. profiles.budget_no_limit  "No limit" on the $0-$10k+ budget slider is an answer. The app also keeps writing budget_max = 10001
--                              (the slider's existing no-limit value) so older readers stay correct. Backfill: budget_max >= 10001
--                              -> budget_no_limit = true (0 rows on Dec 15 2026). budget_max = 0 stays "not answered" (prompted in-app).
--    profiles.lease_flexible   open to other lease lengths (NULL = not answered). profiles.lease_duration already exists.
-- 2. listings.lease_terms_offered  every lease length offered (subset of the listings_lease_term_check values). Backfill from lease_term.
--    listings.ideal_renter_prefs   optional lifestyle preferences for NON-live-in listings. Allow-listed keys only (fair housing: no
--                                  protected class can be stored; see supabase/functions/_shared/matching/idealRenter.ts).
-- 3. host_match_alert_digests / host_match_alert_seen  one digest per listing per day (primary key) + renters already alerted.
--    Used only by notify-host-match-alerts (service role), behind HOST_MATCH_ALERTS_ENABLED (default false). No cron is created.
-- Column grants follow the existing column-level privileges on profiles / listings (both tables use per-column grants).
-- Idempotent: safe to re-run.
-- =====================================================================================================================
begin;

-- 1. Renter move basics -------------------------------------------------------------------------------------------------
alter table public.profiles add column if not exists budget_no_limit boolean not null default false;
alter table public.profiles add column if not exists lease_flexible boolean;
grant select (budget_no_limit, lease_flexible), insert (budget_no_limit, lease_flexible), update (budget_no_limit, lease_flexible)
  on public.profiles to authenticated;

update public.profiles set budget_no_limit = true
 where budget_max >= 10001 and budget_no_limit = false;

-- Host high-match alerts look at recently updated renters.
create index if not exists profiles_updated_at_idx on public.profiles (updated_at desc);

-- 2. Listing lease terms + ideal-renter preferences ---------------------------------------------------------------------
alter table public.listings add column if not exists lease_terms_offered text[];
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'listings_lease_terms_offered_check' and conrelid = 'public.listings'::regclass) then
    alter table public.listings add constraint listings_lease_terms_offered_check check (
      lease_terms_offered is null
      or (cardinality(lease_terms_offered) between 1 and 4
          and lease_terms_offered <@ array['month_to_month','6_months','12_months','24_months']::text[]));
  end if;
end $$;
update public.listings set lease_terms_offered = array[lease_term]
 where lease_terms_offered is null and lease_term in ('month_to_month','6_months','12_months','24_months');

-- Allow-list validator for ideal_renter_prefs (mirrors sanitizeIdealRenterPrefs). Any other key, including every protected class
-- (race, religion, national origin, sex/gender, familial status, disability, age, source of income, ...), fails the CHECK.
create or replace function public.ideal_renter_prefs_valid(p jsonb)
returns boolean language sql immutable set search_path = '' as $fn$
  select p is not null
     and jsonb_typeof(p) = 'object'
     and not exists (select 1 from jsonb_object_keys(p) k
                      where k <> all (array['quiet','wfhFriendly','nonSmoker','guestsMax','cleanlinessMin','sleep']))
     and (not p ? 'quiet'          or jsonb_typeof(p->'quiet') = 'boolean')
     and (not p ? 'wfhFriendly'    or jsonb_typeof(p->'wfhFriendly') = 'boolean')
     and (not p ? 'nonSmoker'      or jsonb_typeof(p->'nonSmoker') = 'boolean')
     and (not p ? 'guestsMax'      or (p->>'guestsMax') in ('rarely','occasionally','frequently'))
     and (not p ? 'cleanlinessMin' or (jsonb_typeof(p->'cleanlinessMin') = 'number' and (p->>'cleanlinessMin') in ('1','2','3','4','5')))
     and (not p ? 'sleep'          or (p->>'sleep') in ('early','night'))
$fn$;
revoke all on function public.ideal_renter_prefs_valid(jsonb) from public;
grant execute on function public.ideal_renter_prefs_valid(jsonb) to anon, authenticated, service_role;

alter table public.listings add column if not exists ideal_renter_prefs jsonb not null default '{}'::jsonb;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'listings_ideal_renter_prefs_check' and conrelid = 'public.listings'::regclass) then
    alter table public.listings add constraint listings_ideal_renter_prefs_check check (public.ideal_renter_prefs_valid(ideal_renter_prefs));
  end if;
end $$;

grant select (lease_terms_offered, ideal_renter_prefs) on public.listings to anon, authenticated;
grant insert (lease_terms_offered, ideal_renter_prefs), update (lease_terms_offered, ideal_renter_prefs) on public.listings to authenticated;

-- 3. Host high-match alerts -------------------------------------------------------------------------------------------
create table if not exists public.host_match_alert_digests (
  listing_id   uuid not null references public.listings(id) on delete cascade,
  host_id      uuid not null references public.users(id) on delete cascade,
  digest_date  date not null,
  renter_count integer not null check (renter_count > 0),
  sent_at      timestamptz not null default now(),
  primary key (listing_id, digest_date)
);
create index if not exists host_match_alert_digests_host_idx on public.host_match_alert_digests (host_id, sent_at desc);

create table if not exists public.host_match_alert_seen (
  listing_id       uuid not null references public.listings(id) on delete cascade,
  renter_id        uuid not null references public.users(id) on delete cascade,
  score            smallint check (score between 0 and 100),
  first_alerted_at timestamptz not null default now(),
  primary key (listing_id, renter_id)
);

alter table public.host_match_alert_digests enable row level security;
alter table public.host_match_alert_seen enable row level security;
revoke all on public.host_match_alert_digests from anon, authenticated;
revoke all on public.host_match_alert_seen from anon, authenticated;
-- A host may read their own digest history (which listing, when, how many). Nobody reads host_match_alert_seen from the API.
grant select on public.host_match_alert_digests to authenticated;
drop policy if exists host_match_alert_digests_own on public.host_match_alert_digests;
create policy host_match_alert_digests_own on public.host_match_alert_digests
  for select to authenticated using (host_id = (select auth.uid()));
grant all on public.host_match_alert_digests, public.host_match_alert_seen to service_role;

commit;
