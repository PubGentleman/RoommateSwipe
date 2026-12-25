-- STATUS CORRECTION (Dec 25 2026, CTO-120): this change IS LIVE in production (lnjupgvvsbdooomvdjho).
-- The older "NOT APPLIED" / "PROPOSED" wording below is historical. Do NOT re-run it against production.
-- See supabase/migrations/README.md.
-- Draft 197 (Dec 25 2026). NOT APPLIED. Additive only.
-- Per-state host listing Terms & Disclosures (Errol, Dec 24 2026).
-- When a host makes a listing live in a state that has an active row in public.state_listing_terms_requirements,
-- and that host has not accepted that state's terms at the required version, the write is refused with
-- errcode 'P1970' (message 'state_terms_required'). The app shows a blocking pop-up first
-- (constants/stateTerms.ts + components/StateTermsModal.tsx).
-- The state comes ONLY from listings.state (never device/browser geolocation). Live data stores 'New York',
-- so the normalizer maps full state names as well as 2-letter codes.
--
-- Live schema facts (read Dec 25 2026 on lnjupgvvsbdooomvdjho):
--   * public.listings has NO status column. A listing is published when is_active is true (pausing keeps is_active true). A draft is is_active = false (there is no is_draft column).
--   * owner column is listings.host_id.
--   * the only listing is 'Sunny Williamsburg' (dc603f17-0448-4a92-9101-88bb612c8353), state 'New York', live.
--     Updates that keep a listing live and in the same state are not checked, so existing live listings keep working.
-- Acceptance rows are written only through record_state_terms_acceptance() (SECURITY DEFINER, own row only),
-- the same pattern as draft 181 record_terms_acceptance().

begin;

-- ---------------------------------------------------------------- state normalizer
create or replace function public.normalize_us_state_code(p_state text)
returns text
language sql
immutable
set search_path = ''
as $$
  with v as (select upper(regexp_replace(btrim(coalesce(p_state, '')), '\s+', ' ', 'g')) as s)
  select case
    when (select s from v) in (
      'AL','AK','AZ','AR','CA','CO','CT','DE','DC','FL','GA','HI','ID','IL','IN','IA','KS','KY','LA','ME','MD','MA','MI','MN',
      'MS','MO','MT','NE','NV','NH','NJ','NM','NY','NC','ND','OH','OK','OR','PA','RI','SC','SD','TN','TX','UT','VT','VA','WA',
      'WV','WI','WY','PR') then (select s from v)
    else (select m.code from (values
      ('ALABAMA','AL'),('ALASKA','AK'),('ARIZONA','AZ'),('ARKANSAS','AR'),('CALIFORNIA','CA'),('COLORADO','CO'),
      ('CONNECTICUT','CT'),('DELAWARE','DE'),('DISTRICT OF COLUMBIA','DC'),('FLORIDA','FL'),('GEORGIA','GA'),('HAWAII','HI'),
      ('IDAHO','ID'),('ILLINOIS','IL'),('INDIANA','IN'),('IOWA','IA'),('KANSAS','KS'),('KENTUCKY','KY'),('LOUISIANA','LA'),
      ('MAINE','ME'),('MARYLAND','MD'),('MASSACHUSETTS','MA'),('MICHIGAN','MI'),('MINNESOTA','MN'),('MISSISSIPPI','MS'),
      ('MISSOURI','MO'),('MONTANA','MT'),('NEBRASKA','NE'),('NEVADA','NV'),('NEW HAMPSHIRE','NH'),('NEW JERSEY','NJ'),
      ('NEW MEXICO','NM'),('NEW YORK','NY'),('NORTH CAROLINA','NC'),('NORTH DAKOTA','ND'),('OHIO','OH'),('OKLAHOMA','OK'),
      ('OREGON','OR'),('PENNSYLVANIA','PA'),('RHODE ISLAND','RI'),('SOUTH CAROLINA','SC'),('SOUTH DAKOTA','SD'),
      ('TENNESSEE','TN'),('TEXAS','TX'),('UTAH','UT'),('VERMONT','VT'),('VIRGINIA','VA'),('WASHINGTON','WA'),
      ('WEST VIRGINIA','WV'),('WISCONSIN','WI'),('WYOMING','WY'),('PUERTO RICO','PR')
    ) as m(name, code) where m.name = (select s from v))
  end;
$$;

revoke all on function public.normalize_us_state_code(text) from public;
grant execute on function public.normalize_us_state_code(text) to anon, authenticated, service_role;

-- ---------------------------------------------------------------- which states require host listing terms
create table if not exists public.state_listing_terms_requirements (
  state_code text primary key check (state_code ~ '^[A-Z]{2}$'),
  terms_version text not null check (length(terms_version) between 1 and 40),
  active boolean not null default true
);

insert into public.state_listing_terms_requirements (state_code, terms_version, active)
values ('NY', '2026-12-24', true)
on conflict (state_code) do nothing;

alter table public.state_listing_terms_requirements enable row level security;

revoke all on table public.state_listing_terms_requirements from public, anon, authenticated;
grant select on table public.state_listing_terms_requirements to anon, authenticated;
grant all on table public.state_listing_terms_requirements to service_role;

drop policy if exists state_listing_terms_requirements_read on public.state_listing_terms_requirements;
create policy state_listing_terms_requirements_read
  on public.state_listing_terms_requirements
  for select
  to anon, authenticated
  using (true);

-- ---------------------------------------------------------------- per-user, per-state acceptances
create table if not exists public.user_state_terms_acceptances (
  user_id uuid not null references public.users(id) on delete cascade,
  state_code text not null check (state_code ~ '^[A-Z]{2}$'),
  terms_version text not null check (length(terms_version) between 1 and 40),
  accepted_at timestamptz not null default now(),
  primary key (user_id, state_code)
);

alter table public.user_state_terms_acceptances enable row level security;

-- Default privileges give anon/authenticated full table rights (including TRUNCATE, which RLS does not cover), so revoke first.
revoke all on table public.user_state_terms_acceptances from public, anon, authenticated;
grant select on table public.user_state_terms_acceptances to authenticated;
grant all on table public.user_state_terms_acceptances to service_role;

drop policy if exists user_state_terms_acceptances_select_own on public.user_state_terms_acceptances;
create policy user_state_terms_acceptances_select_own
  on public.user_state_terms_acceptances
  for select
  to authenticated
  using ((select auth.uid()) = user_id);
-- No INSERT/UPDATE/DELETE policies: clients cannot write rows directly.

-- ---------------------------------------------------------------- record acceptance (own row only)
create or replace function public.record_state_terms_acceptance(p_state_code text, p_version text)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_state text;
  v_version text := btrim(coalesce(p_version, ''));
  v_at timestamptz := now();
begin
  if v_uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  v_state := public.normalize_us_state_code(p_state_code);
  if v_state is null or v_state !~ '^[A-Z]{2}$' then
    raise exception 'invalid state code' using errcode = '22023';
  end if;
  if length(v_version) = 0 or length(v_version) > 40 then
    raise exception 'invalid terms version' using errcode = '22023';
  end if;
  if not exists (select 1 from public.users u where u.id = v_uid) then
    raise exception 'account not found' using errcode = '42501';
  end if;

  insert into public.user_state_terms_acceptances (user_id, state_code, terms_version, accepted_at)
  values (v_uid, v_state, v_version, v_at)
  on conflict (user_id, state_code) do update
    set terms_version = excluded.terms_version,
        accepted_at = excluded.accepted_at;

  return v_at;
end;
$$;

revoke all on function public.record_state_terms_acceptance(text, text) from public, anon;
grant execute on function public.record_state_terms_acceptance(text, text) to authenticated, service_role;

-- ---------------------------------------------------------------- publish guard
create or replace function public.enforce_state_listing_terms()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_role text;
  v_state text;
  v_required text;
  v_new_live boolean;
  v_old_live boolean;
  v_claims text;
begin
  -- session_user, not current_user (current_user is the definer inside SECURITY DEFINER).
  -- Trusted server paths: service role, and direct database sessions (migrations, SQL editor, cron) with no end-user JWT.
  if coalesce(auth.role(), '') = 'service_role' then
    return new;
  end if;
  v_claims := nullif(current_setting('request.jwt.claims', true), '');
  if v_uid is null and v_claims is null and session_user in ('postgres', 'supabase_admin') then
    return new;
  end if;

  -- Published = is_active. Pausing keeps is_active true, so resuming a paused listing is not a new publish.
  -- Drafts are is_active = false. Archived listings are is_active = false.
  v_new_live := coalesce(new.is_active, true) and not coalesce(new.is_archived, false);
  if not v_new_live then
    return new; -- drafts, pauses, rented, archived: never gated
  end if;

  if tg_op = 'UPDATE' then
    v_old_live := coalesce(old.is_active, true) and not coalesce(old.is_archived, false);
    -- Already live and staying in the same state (plain edits of a live listing): not checked.
    if v_old_live
       and public.normalize_us_state_code(old.state) is not distinct from public.normalize_us_state_code(new.state) then
      return new;
    end if;
  end if;

  -- Staff are exempt (same exemption as the Terms consent gate).
  if v_uid is not null then
    select u.role into v_role from public.users u where u.id = v_uid;
    if v_role in ('admin', 'support') then
      return new;
    end if;
  end if;

  v_state := public.normalize_us_state_code(new.state);
  if v_state is null then
    return new; -- no recognizable listing state (e.g. 'TBD' on an unfinished draft)
  end if;

  select r.terms_version into v_required
    from public.state_listing_terms_requirements r
   where r.state_code = v_state and r.active;
  if v_required is null then
    return new; -- this state has no active state-terms requirement
  end if;

  if new.host_id is null or not exists (
    select 1 from public.user_state_terms_acceptances a
     where a.user_id = new.host_id
       and a.state_code = v_state
       and a.terms_version = v_required
  ) then
    raise exception 'state_terms_required'
      using errcode = 'P1970',
            detail = format('Accept the %s listing terms (version %s) before publishing.', v_state, v_required),
            hint = v_state;
  end if;

  return new;
end;
$$;

revoke all on function public.enforce_state_listing_terms() from public, anon, authenticated;

drop trigger if exists trg_listings_state_terms_guard on public.listings;
create trigger trg_listings_state_terms_guard
  before insert or update on public.listings
  for each row execute function public.enforce_state_listing_terms();

commit;
