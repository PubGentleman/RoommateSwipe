-- LOCAL STUB TEST ONLY for draft 193. Never run against production. Builds a minimal stand-in schema, applies draft 193,
-- checks it, applies the rollback and checks the schema is back. Run on an EMPTY local Postgres:
--   psql -v ON_ERROR_STOP=1 -f run_local_test.sql
\set QUIET on
create schema if not exists auth;
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role; end if;
end $$;
create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
grant usage on schema auth, public to authenticated, anon, service_role;
grant execute on function auth.uid() to authenticated, anon, service_role;

create table public.users (id uuid primary key, role text not null);
create table public.profiles (id uuid primary key default gen_random_uuid(), user_id uuid unique references public.users(id),
  budget_max integer, move_in_date date, lease_duration text, updated_at timestamptz default now());
create table public.listings (id uuid primary key, host_id uuid references public.users(id) on delete cascade, title text,
  lease_term text check (lease_term = any (array['month_to_month','6_months','12_months','24_months'])), rent integer);
-- Column-level grants like production (per-column privileges on both tables).
grant select (id, user_id, budget_max, move_in_date, lease_duration), insert (user_id, budget_max, move_in_date, lease_duration),
  update (budget_max, move_in_date, lease_duration) on public.profiles to authenticated;
grant select (id, host_id, title, lease_term, rent) on public.listings to anon, authenticated;
grant insert (id, host_id, title, lease_term, rent), update (title, lease_term, rent) on public.listings to authenticated;

insert into public.users values ('00000000-0000-0000-0000-0000000000a1', 'renter'), ('00000000-0000-0000-0000-0000000000a2', 'renter'),
  ('00000000-0000-0000-0000-0000000000b1', 'host');
insert into public.profiles (user_id, budget_max, lease_duration) values
  ('00000000-0000-0000-0000-0000000000a1', 10001, '1_year'), ('00000000-0000-0000-0000-0000000000a2', 1800, null);
insert into public.listings values ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000b1', 'Room', '6_months', 1500),
  ('00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000b1', 'Unit', null, 3000);

\i ../193_matching_gaps_PROPOSED_NOT_APPLIED.sql
-- idempotent: a second run changes nothing and does not fail
\i ../193_matching_gaps_PROPOSED_NOT_APPLIED.sql

create or replace function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$
begin if not ok then raise exception 'FAIL: %', what; end if; raise notice 'ok: %', what; end $$;

select pg_temp.check((select budget_no_limit and budget_max = 10001 from public.profiles where user_id = '00000000-0000-0000-0000-0000000000a1'), 'budget 10001 backfilled to No limit');
select pg_temp.check((select not budget_no_limit and budget_max = 1800 from public.profiles where user_id = '00000000-0000-0000-0000-0000000000a2'), 'real budget untouched');
select pg_temp.check((select lease_terms_offered = array['6_months'] from public.listings where id = '00000000-0000-0000-0000-0000000000c1'), 'lease_terms_offered backfilled from lease_term');
select pg_temp.check((select lease_terms_offered is null and ideal_renter_prefs = '{}'::jsonb from public.listings where id = '00000000-0000-0000-0000-0000000000c2'), 'no lease_term: stays null; prefs default {}');

-- valid prefs save
update public.listings set ideal_renter_prefs = '{"quiet":true,"nonSmoker":true,"guestsMax":"rarely","cleanlinessMin":4,"sleep":"early","wfhFriendly":true}' where id = '00000000-0000-0000-0000-0000000000c2';
select pg_temp.check(true, 'allow-listed prefs accepted');
-- protected classes and junk are rejected by the CHECK
do $$
declare bad text; rejected int := 0;
begin
  foreach bad in array array['{"gender":"female"}','{"age":"under 30"}','{"religion":"x"}','{"familyStatus":"no kids"}','{"children":false}',
    '{"sourceOfIncome":"no vouchers"}','{"race":"x"}','{"nationalOrigin":"x"}','{"disability":false}','{"quiet":"yes"}','{"guestsMax":"never"}',
    '{"cleanlinessMin":7}','{"sleep":"noon"}','[]','"quiet"'] loop
    begin
      update public.listings set ideal_renter_prefs = bad::jsonb where id = '00000000-0000-0000-0000-0000000000c1';
      raise exception 'FAIL: accepted %', bad;
    exception when check_violation then rejected := rejected + 1;
    end;
  end loop;
  raise notice 'ok: % bad prefs rejected', rejected;
end $$;
do $$ begin
  begin update public.listings set lease_terms_offered = array['3_months'] where id = '00000000-0000-0000-0000-0000000000c1'; raise exception 'FAIL: 3_months accepted';
  exception when check_violation then raise notice 'ok: unknown lease term rejected'; end;
  begin update public.listings set lease_terms_offered = '{}' where id = '00000000-0000-0000-0000-0000000000c1'; raise exception 'FAIL: empty array accepted';
  exception when check_violation then raise notice 'ok: empty lease_terms_offered rejected'; end;
end $$;
update public.listings set lease_terms_offered = array['month_to_month','12_months'] where id = '00000000-0000-0000-0000-0000000000c1';

-- grants
select pg_temp.check(has_column_privilege('authenticated', 'public.profiles', 'budget_no_limit', 'UPDATE'), 'authenticated can update budget_no_limit');
select pg_temp.check(has_column_privilege('authenticated', 'public.profiles', 'lease_flexible', 'SELECT'), 'authenticated can read lease_flexible');
select pg_temp.check(not has_column_privilege('anon', 'public.profiles', 'budget_no_limit', 'SELECT'), 'anon cannot read budget_no_limit');
select pg_temp.check(has_column_privilege('anon', 'public.listings', 'ideal_renter_prefs', 'SELECT'), 'anon can read ideal_renter_prefs');
select pg_temp.check(not has_column_privilege('anon', 'public.listings', 'ideal_renter_prefs', 'UPDATE'), 'anon cannot write ideal_renter_prefs');
select pg_temp.check(not has_table_privilege('authenticated', 'public.host_match_alert_seen', 'SELECT'), 'nobody reads host_match_alert_seen from the API');
select pg_temp.check(not has_table_privilege('authenticated', 'public.host_match_alert_digests', 'INSERT'), 'clients cannot insert digests');

-- one digest per listing per day
insert into public.host_match_alert_digests (listing_id, host_id, digest_date, renter_count) values ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000b1', '2026-12-15', 2);
do $$ begin
  insert into public.host_match_alert_digests (listing_id, host_id, digest_date, renter_count) values ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000b1', '2026-12-15', 1);
  raise exception 'FAIL: second digest same day accepted';
exception when unique_violation then raise notice 'ok: second digest on the same day rejected'; end $$;
insert into public.host_match_alert_digests (listing_id, host_id, digest_date, renter_count) values ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000b1', '2026-12-16', 1);

-- RLS: the host sees their own digests; another user sees none
set role authenticated;
select set_config('test.uid', '00000000-0000-0000-0000-0000000000b1', false);
select pg_temp.check((select count(*) from public.host_match_alert_digests) = 2, 'host reads own digests');
select set_config('test.uid', '00000000-0000-0000-0000-0000000000a1', false);
select pg_temp.check((select count(*) from public.host_match_alert_digests) = 0, 'other users read no digests');
reset role;

-- Rollback
\i ../193_matching_gaps_rollback_PROPOSED_NOT_APPLIED.sql
select pg_temp.check((select budget_max = 10001 from public.profiles where user_id = '00000000-0000-0000-0000-0000000000a1'), 'rollback keeps No limit as 10001');
select pg_temp.check(not exists (select 1 from information_schema.columns where table_schema = 'public' and column_name in ('budget_no_limit','lease_flexible','lease_terms_offered','ideal_renter_prefs')), 'rollback drops the columns');
select pg_temp.check(to_regclass('public.host_match_alert_digests') is null and to_regclass('public.host_match_alert_seen') is null, 'rollback drops the alert tables');
select pg_temp.check(to_regprocedure('public.ideal_renter_prefs_valid(jsonb)') is null, 'rollback drops the validator');
select pg_temp.check((select lease_term = '6_months' from public.listings where id = '00000000-0000-0000-0000-0000000000c1'), 'lease_term untouched');
\echo ALL 193 LOCAL TESTS PASSED
