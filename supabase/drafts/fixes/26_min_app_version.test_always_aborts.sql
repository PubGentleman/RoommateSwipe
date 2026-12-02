-- 26_min_app_version.test_always_aborts.sql
-- ALWAYS-ABORTING TEST for draft 26 (min app version). Runs inside ONE DO block: temporary fixtures (auth.users via the real sign-up trigger chain), applies the draft DDL(s) 26 then the 26 rollback, tests as
-- SET LOCAL ROLE anon/authenticated/service_role with simulated JWT claims, applies the ROLLBACK and re-checks, then RAISEs EXCEPTION so EVERYTHING is rolled back
-- (nothing applied, nothing persisted). Results come back in the error text ('RESULT' + one PASS/FAIL line per check). Needs drafts 16-18 applied (they are).
-- Baseline-count check plan (run AFTER, read-only): all 161 tables equal fixes/applied/step5-baseline.json (or the latest step8 snapshot), plus catalog checks listed in step9 plan.

do $outer$
declare
  ua uuid := gen_random_uuid();
  out text := '';
begin
  create or replace function pg_temp.t(label text, expected text, who uuid, role_ text, kind text, stmt text) returns text
  language plpgsql as $f$
  declare n bigint; res text; st text; msg text; tx text;
  begin
    begin
      perform set_config('request.jwt.claims', case when who is null then '' else json_build_object('sub', who, 'role', role_)::text end, true);
      execute 'set local role ' || role_;
      if kind = 'q' then execute stmt into tx; res := tx;
      else execute stmt; get diagnostics n = row_count; res := n::text; end if;
      execute 'reset role';
    exception when others then
      get stacked diagnostics st = returned_sqlstate, msg = message_text;
      execute 'reset role';
      res := 'ERR:' || st || ':' || case when msg ilike '%row-level security%' then 'rls' when msg ilike '%permission denied%' then 'perm' when msg ilike '%only for renter%' then 'renteronly' when msg ilike '%does not exist%' then 'missing' else left(msg,60) end;
    end;
    if expected = 'ERR' then
      return (case when res like 'ERR:%' then 'PASS ' else 'FAIL ' end) || label || ' -> ' || left(res,160);
    elsif expected like 'ERR:%' then
      return (case when res like 'ERR:%:' || substr(expected,5) then 'PASS ' else 'FAIL ' end) || label || ' -> ' || left(res,160) || ' (want ' || expected || ')';
    elsif expected like '~%' then
      return (case when res like substr(expected,2) then 'PASS ' else 'FAIL ' end) || label || ' -> ' || left(res,160) || ' (want like ' || substr(expected,2) || ')';
    else
      return (case when res = expected then 'PASS ' else 'FAIL ' end) || label || ' -> ' || left(res,160) || ' (want ' || expected || ')';
    end if;
  end $f$;
  insert into auth.users (id, email, raw_user_meta_data) values (ua,'zz26-a@example.invalid','{"full_name":"Ann Zzaquux","first_name":"Ann","last_name":"Zzaquux"}');
  out := out || pg_temp.t('B0 BASELINE: function does not exist yet', 'ERR:missing', null, 'anon', 'q', $q$select coalesce(public.get_min_app_version('ios'),'NULL')$q$) || E'\n';

  -- ===== DDL =====

create table if not exists public.app_min_versions (
  platform    text primary key check (platform in ('ios', 'android')),
  min_version text not null check (min_version ~ '^[0-9]+(\.[0-9]+){0,3}$'),
  updated_at  timestamptz not null default now()
);
alter table public.app_min_versions enable row level security;
revoke all on public.app_min_versions from public, anon, authenticated;

create or replace function public.get_min_app_version(p_platform text)
returns text
language sql
stable
security definer
set search_path to ''
as $function$
  select m.min_version from public.app_min_versions m where m.platform = p_platform;
$function$;
revoke all on function public.get_min_app_version(text) from public;
grant execute on function public.get_min_app_version(text) to anon, authenticated;

  out := out || pg_temp.t('A1 empty table = gate off (ios) for a signed-out app', 'NULL', null, 'anon', 'q', $q$select coalesce(public.get_min_app_version('ios'),'NULL')$q$) || E'\n';
  out := out || pg_temp.t('A2 empty table = gate off (android) for a signed-in app', 'NULL', ua, 'authenticated', 'q', $q$select coalesce(public.get_min_app_version('android'),'NULL')$q$) || E'\n';
  insert into public.app_min_versions (platform, min_version) values ('ios','1.0.3'), ('android','2.0');
  out := out || pg_temp.t('A3 anon reads the ios minimum', '1.0.3', null, 'anon', 'q', $q$select coalesce(public.get_min_app_version('ios'),'NULL')$q$) || E'\n';
  out := out || pg_temp.t('A4 signed-in reads the android minimum', '2.0', ua, 'authenticated', 'q', $q$select coalesce(public.get_min_app_version('android'),'NULL')$q$) || E'\n';
  out := out || pg_temp.t('A5 unknown platform gets NULL', 'NULL', null, 'anon', 'q', $q$select coalesce(public.get_min_app_version('web'),'NULL')$q$) || E'\n';
  out := out || pg_temp.t('A6 nobody can read the table directly (anon)', 'ERR:perm', null, 'anon', 'q', $q$select count(*)::text from public.app_min_versions$q$) || E'\n';
  out := out || pg_temp.t('A7 nobody can read the table directly (signed in)', 'ERR:perm', ua, 'authenticated', 'q', $q$select count(*)::text from public.app_min_versions$q$) || E'\n';
  out := out || pg_temp.t('A8 nobody can write it (signed in)', 'ERR:perm', ua, 'authenticated', 'd', $q$insert into public.app_min_versions (platform, min_version) values ('ios','9.9')$q$) || E'\n';
  out := out || pg_temp.t('A9 a junk version is rejected', 'ERR:new row%', null, 'service_role', 'd', $q$update public.app_min_versions set min_version = 'latest' where platform = 'ios'$q$) || E'\n';
  out := out || pg_temp.t('A10 a junk platform is rejected', 'ERR:new row%', null, 'service_role', 'd', $q$insert into public.app_min_versions (platform, min_version) values ('web','1.0')$q$) || E'\n';
  -- ===== ROLLBACK =====
drop function if exists public.get_min_app_version(text);
drop table if exists public.app_min_versions;

  out := out || pg_temp.t('R1 after rollback the function is gone', 'ERR:missing', null, 'anon', 'q', $q$select coalesce(public.get_min_app_version('ios'),'NULL')$q$) || E'\n';
  out := out || pg_temp.t('R2 after rollback the table is gone', '0', null, 'service_role', 'q', $q$select count(*)::text from pg_class where relname = 'app_min_versions' and relnamespace = 'public'::regnamespace$q$) || E'\n';

  raise exception 'RESULT%', E'\n' || out;
end
$outer$;
