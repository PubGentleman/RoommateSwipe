-- 21_display_name_business.test_always_aborts.sql
-- ALWAYS-ABORTING TEST for draft 21 (display_name for businesses). Runs inside ONE DO block: temporary fixtures (auth.users via the real sign-up trigger chain), applies the draft DDL(s) 21 then its rollback, tests as
-- SET LOCAL ROLE anon/authenticated/service_role with simulated JWT claims, applies the ROLLBACK and re-checks, then RAISEs EXCEPTION so EVERYTHING is rolled back
-- (nothing applied, nothing persisted). Results come back in the error text ('RESULT' + one PASS/FAIL line per check). Needs drafts 16-18 applied (they are).
-- Baseline-count check plan (run AFTER, read-only): all 161 tables equal fixes/applied/step5-baseline.json (or the latest step8 snapshot), plus catalog checks listed in step9 plan.

do $outer$
declare
  ua uuid := gen_random_uuid(); uh uuid := gen_random_uuid(); ug uuid := gen_random_uuid(); uc uuid := gen_random_uuid(); ur uuid := gen_random_uuid();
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
  insert into auth.users (id, email, raw_user_meta_data) values
    (ua,'zz21-a@example.invalid','{"full_name":"Ann Zzaquux","first_name":"Ann","last_name":"Zzaquux"}'), (uh,'zz21-h@example.invalid','{"full_name":"Hal Zzhost","first_name":"Hal","last_name":"Zzhost"}'),
    (ug,'zz21-g@example.invalid','{"full_name":"Gus Zzagent","first_name":"Gus","last_name":"Zzagent"}'), (uc,'zz21-c@example.invalid','{"full_name":"Cora Zzcee","first_name":"Cora","last_name":"Zzcee"}'),
    (ur,'zz21-r@example.invalid','{"full_name":"Rae Zzrenter","first_name":"Rae","last_name":"Zzrenter"}');
  update public.users set role='host', host_type='individual', company_name='Zz Individual Co' where id = uh;
  update public.users set role='host', host_type='agent', company_name='Zz Agency' where id = ug;
  update public.users set role='host', host_type='company', company_name='  Zz   Realty Group ' where id = uc;
  out := out || pg_temp.t('B0 BASELINE: the company host shows the PERSON name (Cora Z.)', 'Cora Z.', null, 'service_role', 'q', format($q$select display_name from public.users where id = %L$q$, uc)) || E'\n';

  -- ===== DDL =====

create or replace function public.compute_display_name(p_first text, p_last text, p_full text, p_host_type text, p_company text)
returns text
language sql
immutable
set search_path to ''
as $function$
  select case
           when p_host_type = 'company' and nullif(btrim(regexp_replace(coalesce(p_company, ''), '\s+', ' ', 'g')), '') is not null
             then nullif(btrim(regexp_replace(coalesce(p_company, ''), '\s+', ' ', 'g')), '')
           else public.compute_display_name(p_first, p_last, p_full)
         end;
$function$;

create or replace function public.users_sync_display_name()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
begin
  new.display_name := public.compute_display_name(new.first_name, new.last_name, new.full_name, new.host_type, new.company_name);
  return new;
end;
$function$;

drop trigger if exists users_sync_display_name on public.users;
create trigger users_sync_display_name
  before insert or update of first_name, last_name, full_name, host_type, company_name on public.users
  for each row execute function public.users_sync_display_name();

update public.users
   set display_name = public.compute_display_name(first_name, last_name, full_name, host_type, company_name)
 where host_type = 'company'
   and display_name is distinct from public.compute_display_name(first_name, last_name, full_name, host_type, company_name);

  out := out || pg_temp.t('A1 company host: the BUSINESS name, whitespace normalised', 'Zz Realty Group', null, 'service_role', 'q', format($q$select display_name from public.users where id = %L$q$, uc)) || E'\n';
  out := out || pg_temp.t('A2 individual host with a company_name set: still First L.', 'Hal Z.', null, 'service_role', 'q', format($q$select display_name from public.users where id = %L$q$, uh)) || E'\n';
  out := out || pg_temp.t('A3 agent with a company_name set: still First L.', 'Gus Z.', null, 'service_role', 'q', format($q$select display_name from public.users where id = %L$q$, ug)) || E'\n';
  out := out || pg_temp.t('A4 renter unchanged', 'Ann Z.', null, 'service_role', 'q', format($q$select display_name from public.users where id = %L$q$, ua)) || E'\n';
  out := out || pg_temp.t('A5 no last name anywhere in the company display_name', '0', null, 'service_role', 'q', format($q$select count(*)::text from public.users where id = %L and display_name ~* 'zzcee'$q$, uc)) || E'\n';
  update public.users set host_type = 'individual' where id = uc;
  out := out || pg_temp.t('A6 flipping host_type company->individual returns First L. (trigger fires on host_type)', 'Cora Z.', null, 'service_role', 'q', format($q$select display_name from public.users where id = %L$q$, uc)) || E'\n';
  update public.users set host_type = 'company' where id = uc;
  out := out || pg_temp.t('A7 flipping back to company returns the business name', 'Zz Realty Group', null, 'service_role', 'q', format($q$select display_name from public.users where id = %L$q$, uc)) || E'\n';
  update public.users set company_name = '   ' where id = uc;
  out := out || pg_temp.t('A8 company host with a BLANK company name falls back to First L.', 'Cora Z.', null, 'service_role', 'q', format($q$select display_name from public.users where id = %L$q$, uc)) || E'\n';
  update public.users set company_name = 'Zz Realty Group' where id = uc;
  update public.users set display_name = 'stale' where id = uc;
  update public.users set display_name = public.compute_display_name(first_name, last_name, full_name, host_type, company_name) where host_type = 'company' and id = uc and display_name is distinct from public.compute_display_name(first_name, last_name, full_name, host_type, company_name);
  out := out || pg_temp.t('A9 backfill statement repairs a stale company display_name', 'Zz Realty Group', null, 'service_role', 'q', format($q$select display_name from public.users where id = %L$q$, uc)) || E'\n';
  out := out || pg_temp.t('A10 3-argument function unchanged', 'Jane D.', null, 'service_role', 'q', $q$select public.compute_display_name('Jane','Doe',null)$q$) || E'\n';
  out := out || pg_temp.t('A11 5-argument function, non-company', 'Jane D.', null, 'service_role', 'q', $q$select public.compute_display_name('Jane','Doe',null,'agent','Acme')$q$) || E'\n';
  -- ===== ROLLBACK =====
create or replace function public.users_sync_display_name()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
begin
  new.display_name := public.compute_display_name(new.first_name, new.last_name, new.full_name);
  return new;
end;
$function$;

drop trigger if exists users_sync_display_name on public.users;
create trigger users_sync_display_name
  before insert or update of first_name, last_name, full_name on public.users
  for each row execute function public.users_sync_display_name();

update public.users
   set display_name = public.compute_display_name(first_name, last_name, full_name)
 where host_type = 'company'
   and display_name is distinct from public.compute_display_name(first_name, last_name, full_name);

drop function if exists public.compute_display_name(text, text, text, text, text);

  update public.users set company_name = 'Zz Realty Group 2' where id = uc;
  update public.users set host_type = 'company' where id = uc;
  out := out || pg_temp.t('R1 after rollback the company host shows the person name again', 'Cora Z.', null, 'service_role', 'q', format($q$select display_name from public.users where id = %L$q$, uc)) || E'\n';
  out := out || pg_temp.t('R2 after rollback the 5-argument overload is gone', 'ERR:missing', null, 'service_role', 'q', $q$select public.compute_display_name('a','b','c','company','d')$q$) || E'\n';

  raise exception 'RESULT%', E'\n' || out;
end
$outer$;
