-- 24_revoke_last_name_full_name_C.test_always_aborts.sql
-- ALWAYS-ABORTING TEST for draft 24 (migration C: revoke last_name/full_name). Runs inside ONE DO block: temporary fixtures (auth.users via the real sign-up trigger chain), applies the draft DDL(s) 21, 22, 23, 24 then the 24 rollback, tests as
-- SET LOCAL ROLE anon/authenticated/service_role with simulated JWT claims, applies the ROLLBACK and re-checks, then RAISEs EXCEPTION so EVERYTHING is rolled back
-- (nothing applied, nothing persisted). Results come back in the error text ('RESULT' + one PASS/FAIL line per check). Needs drafts 16-18 applied (they are).
-- Baseline-count check plan (run AFTER, read-only): all 161 tables equal fixes/applied/step5-baseline.json (or the latest step8 snapshot), plus catalog checks listed in step9 plan.

do $outer$
declare
  us uuid := gen_random_uuid(); ua uuid := gen_random_uuid(); ut uuid := gen_random_uuid(); uc uuid := gen_random_uuid();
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
    (us,'zz24-staff@example.invalid','{"full_name":"Sue Zzstaff","first_name":"Sue","last_name":"Zzstaff"}'), (ua,'zz24-a@example.invalid','{"full_name":"Ann Zzaquux","first_name":"Ann","last_name":"Zzaquux"}'),
    (ut,'zz24-t@example.invalid','{"full_name":"Tara Zztarget","first_name":"Tara","last_name":"Zztarget"}'), (uc,'zz24-c@example.invalid','{"full_name":"Cora Zzcee","first_name":"Cora","last_name":"Zzcee"}');
  insert into public.admin_users (user_id) values (us);
  update public.users set role='host', host_type='company', company_name='Zz Realty Group' where id = uc;
  out := out || pg_temp.t('B0 BASELINE: another user can read last_name (the hole)', 'Zztarget', ua, 'authenticated', 'q', format($q$select last_name from public.users where id = %L$q$, ut)) || E'\n';
  out := out || pg_temp.t('B1 BASELINE: another user can read full_name (the hole)', 'Tara Zztarget', ua, 'authenticated', 'q', format($q$select full_name from public.users where id = %L$q$, ut)) || E'\n';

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


  -- ===== DDL =====

create schema if not exists private;

create table if not exists private.profile_slug_backup (
  user_id uuid primary key,
  old_slug text,
  saved_at timestamptz not null default now()
);
revoke all on private.profile_slug_backup from public, anon, authenticated;

create or replace function public.make_profile_slug(p_display text, p_id uuid)
returns text
language plpgsql
security definer
set search_path to ''
as $function$
declare
  base text;
  cand text;
begin
  base := lower(regexp_replace(coalesce(p_display, ''), '[^a-zA-Z0-9]+', '-', 'g'));
  base := trim(both '-' from base);
  if base = '' then base := 'member'; end if;
  base := left(base, 40);
  loop
    cand := base || '-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8);
    exit when not exists (select 1 from public.users u where u.profile_slug = cand and u.id is distinct from p_id);
  end loop;
  return cand;
end;
$function$;
revoke all on function public.make_profile_slug(text, uuid) from public, anon, authenticated;

create or replace function public.generate_profile_slug()
returns trigger
language plpgsql
set search_path to ''
as $function$
declare d text;
begin
  if new.profile_slug is null then
    d := public.compute_display_name(new.first_name, new.last_name, new.full_name, new.host_type, new.company_name);
    if d is not null then
      new.profile_slug := public.make_profile_slug(d, new.id);
    end if;
  end if;
  return new;
end;
$function$;

insert into private.profile_slug_backup (user_id, old_slug)
select id, profile_slug from public.users where profile_slug is not null
on conflict (user_id) do nothing;

update public.users u
   set profile_slug = public.make_profile_slug(
         coalesce(u.display_name, public.compute_display_name(u.first_name, u.last_name, u.full_name, u.host_type, u.company_name)), u.id)
 where u.profile_slug is not null;

create or replace function public.listings_set_host_name()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
begin
  if new.host_id is not null and new.host_name is not null then
    new.host_name := (select u.display_name from public.users u where u.id = new.host_id);
  end if;
  return new;
end;
$function$;
revoke all on function public.listings_set_host_name() from public, anon, authenticated;

drop trigger if exists listings_set_host_name on public.listings;
create trigger listings_set_host_name
  before insert or update of host_name, host_id on public.listings
  for each row execute function public.listings_set_host_name();

update public.listings l
   set host_name = u.display_name
  from public.users u
 where u.id = l.host_id and l.host_name is not null and l.host_name is distinct from u.display_name;

revoke insert (profile_slug), update (profile_slug) on public.users from authenticated;


  -- ===== DDL =====

create or replace function public.admin_user_names(p_ids uuid[])
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare v_rows jsonb;
begin
  perform public._admin_gate(false);
  if p_ids is null or cardinality(p_ids) > 200 then raise exception 'bad_request' using errcode = '22023'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'full_name', u.full_name, 'email', u.email, 'avatar_url', u.avatar_url)), '[]'::jsonb)
    into v_rows from public.users u where u.id = any (p_ids);
  perform public._admin_audit('user.names', 'user', null, null, null, null, jsonb_build_object('count', cardinality(p_ids)));
  return v_rows;
end
$function$;
revoke all on function public.admin_user_names(uuid[]) from public, anon;
grant execute on function public.admin_user_names(uuid[]) to authenticated;


  -- ===== DDL =====

revoke select (last_name, full_name) on public.users from authenticated, anon;
revoke select (last_name, full_name) on public.users from public;

  out := out || pg_temp.t('A1 other user: last_name is denied', 'ERR:perm', ua, 'authenticated', 'q', format($q$select last_name from public.users where id = %L$q$, ut)) || E'\n';
  out := out || pg_temp.t('A2 other user: full_name is denied', 'ERR:perm', ua, 'authenticated', 'q', format($q$select full_name from public.users where id = %L$q$, ut)) || E'\n';
  out := out || pg_temp.t('A3 own row: full_name is ALSO denied by column select (own name must come from the RPC)', 'ERR:perm', ua, 'authenticated', 'q', format($q$select full_name from public.users where id = %L$q$, ua)) || E'\n';
  out := out || pg_temp.t('A4 select * is denied (as before)', 'ERR:perm', ua, 'authenticated', 'q', format($q$select count(*)::text from (select * from public.users where id = %L) x$q$, ut)) || E'\n';
  out := out || pg_temp.t('A5 display_name of another user is readable', 'Tara Z.', ua, 'authenticated', 'q', format($q$select display_name from public.users where id = %L$q$, ut)) || E'\n';
  out := out || pg_temp.t('A6 first_name of another user is readable', 'Tara', ua, 'authenticated', 'q', format($q$select first_name from public.users where id = %L$q$, ut)) || E'\n';
  out := out || pg_temp.t('A7 company display_name is the business name', 'Zz Realty Group', ua, 'authenticated', 'q', format($q$select display_name from public.users where id = %L$q$, uc)) || E'\n';
  out := out || pg_temp.t('A8 own full name through get_my_user() still works', 'Ann Zzaquux', ua, 'authenticated', 'q', $q$select full_name from public.get_my_user()$q$) || E'\n';
  out := out || pg_temp.t('A9 own last name through get_my_user() still works', 'Zzaquux', ua, 'authenticated', 'q', $q$select last_name from public.get_my_user()$q$) || E'\n';
  out := out || pg_temp.t('A10 get_my_user() returns only the caller (1 row)', '1', ua, 'authenticated', 'q', $q$select count(*)::text from public.get_my_user()$q$) || E'\n';
  out := out || pg_temp.t('A11 anon cannot read the columns', 'ERR:perm', null, 'anon', 'q', format($q$select full_name from public.users where id = %L$q$, ut)) || E'\n';
  out := out || pg_temp.t('A12 service_role (Edge Functions) still reads full_name', 'Tara Zztarget', null, 'service_role', 'q', format($q$select full_name from public.users where id = %L$q$, ut)) || E'\n';
  out := out || pg_temp.t('A13 staff reads the full name through admin_user_names', 'Tara Zztarget', us, 'authenticated', 'q', format($q$select (public.admin_user_names(array[%L::uuid]))->0->>'full_name'$q$, ut)) || E'\n';
  out := out || pg_temp.t('A14 staff search still returns full_name (admin_search_users)', 'Tara Zztarget', us, 'authenticated', 'q', $q$select ((public.admin_search_users('zztarget', 5, 0))->'rows'->0->>'full_name')$q$) || E'\n';
  out := out || pg_temp.t('A15 a user can still UPDATE their own names by id (writes are not revoked)', '1', ua, 'authenticated', 'd', format($q$update public.users set last_name = 'Zzaquux' where id = %L$q$, ua)) || E'\n';
  out := out || pg_temp.t('A16a update own first_name', '1', ua, 'authenticated', 'd', format($q$update public.users set first_name = 'Anna' where id = %L$q$, ua)) || E'\n';
  out := out || pg_temp.t('A16 the display_name trigger still fires after the revoke', 'Anna Z.', ua, 'authenticated', 'q', format($q$select display_name from public.users where id = %L$q$, ua)) || E'\n';
  out := out || pg_temp.t('A17 documented limit: an UPDATE that FILTERS on full_name is denied', 'ERR:perm', ua, 'authenticated', 'd', format($q$update public.users set bio = 'x' where id = %L and full_name is not null$q$, ua)) || E'\n';
  out := out || pg_temp.t('A18 another users slug is readable and carries no last name', '1', ua, 'authenticated', 'q', format($q$select count(*)::text from public.users where id = %L and profile_slug ~ '^tara-z-[0-9a-f]{8}$'$q$, ut)) || E'\n';
  out := out || pg_temp.t('A19 last_name cannot be probed even in a WHERE filter', 'ERR:perm', ua, 'authenticated', 'q', format($q$select count(*)::text from public.users where id = %L and last_name is not null$q$, ut)) || E'\n';
  -- ===== ROLLBACK (24 only) =====
grant select (last_name, full_name) on public.users to authenticated;

  out := out || pg_temp.t('R1 after rollback full_name is readable again', 'Tara Zztarget', ua, 'authenticated', 'q', format($q$select full_name from public.users where id = %L$q$, ut)) || E'\n';

  raise exception 'RESULT%', E'\n' || out;
end
$outer$;
