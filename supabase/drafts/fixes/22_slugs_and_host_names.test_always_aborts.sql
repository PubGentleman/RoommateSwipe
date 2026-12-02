-- 22_slugs_and_host_names.test_always_aborts.sql
-- ALWAYS-ABORTING TEST for draft 22 (slugs and host names). Runs inside ONE DO block: temporary fixtures (auth.users via the real sign-up trigger chain), applies the draft DDL(s) 21, 22 then the 22 rollback, tests as
-- SET LOCAL ROLE anon/authenticated/service_role with simulated JWT claims, applies the ROLLBACK and re-checks, then RAISEs EXCEPTION so EVERYTHING is rolled back
-- (nothing applied, nothing persisted). Results come back in the error text ('RESULT' + one PASS/FAIL line per check). Needs drafts 16-18 applied (they are).
-- Baseline-count check plan (run AFTER, read-only): all 161 tables equal fixes/applied/step5-baseline.json (or the latest step8 snapshot), plus catalog checks listed in step9 plan.

do $outer$
declare
  ua uuid := gen_random_uuid(); ub uuid := gen_random_uuid(); uc uuid := gen_random_uuid(); un uuid := gen_random_uuid(); u2 uuid := gen_random_uuid(); u3 uuid := gen_random_uuid(); unew uuid := gen_random_uuid(); lid uuid; lid2 uuid; s1 text; s2 text; old_ann text;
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
    (ua,'zz22-a@example.invalid','{"full_name":"Ann Zzaquux","first_name":"Ann","last_name":"Zzaquux"}'), (ub,'zz22-b@example.invalid','{"full_name":"Bob Zzbquux","first_name":"Bob","last_name":"Zzbquux"}'),
    (uc,'zz22-c@example.invalid','{"full_name":"Cora Zzcee","first_name":"Cora","last_name":"Zzcee"}'), (un,'zz22-n@example.invalid','{"full_name":"李 小龍","first_name":"李","last_name":"小龍"}'),
    (u2,'zz22-s2@example.invalid','{"full_name":"Sam Zzsage","first_name":"Sam","last_name":"Zzsage"}'), (u3,'zz22-s3@example.invalid','{"full_name":"Sam Zzsmith","first_name":"Sam","last_name":"Zzsmith"}');
  update public.users set role='host', host_type='company', company_name='Zz Realty Group' where id = uc;
  update public.users set profile_slug = 'zz22-ann-zzaquux' where id = ua;
  select profile_slug into old_ann from public.users where id = ua;
  out := out || pg_temp.t('B0 BASELINE: a slug carries the last name (old rule)', 'zz22-ann-zzaquux', null, 'service_role', 'q', format($q$select profile_slug from public.users where id = %L$q$, ua)) || E'\n';
  out := out || pg_temp.t('B1 BASELINE: a signed-in user can write their own profile_slug (the hole)', '1', ub, 'authenticated', 'd', format($q$update public.users set profile_slug = 'zz22-bob-zzbquux' where id = %L$q$, ub)) || E'\n';
  update public.users set profile_slug = 'zz22-bob-zzbquux-old' where id = ub;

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

  out := out || pg_temp.t('A1 no regenerated slug contains a last name', '0', null, 'service_role', 'q', $q$select count(*)::text from public.users where email like 'zz22-%@example.invalid' and profile_slug ~* 'zz(aquux|bquux|cee|sage|smith)'$q$) || E'\n';
  out := out || pg_temp.t('A2 renter slug = lower display name + 8 hex', '1', null, 'service_role', 'q', format($q$select count(*)::text from public.users where id = %L and profile_slug ~ '^ann-z-[0-9a-f]{8}$'$q$, ua)) || E'\n';
  out := out || pg_temp.t('A3 company host slug uses the business name', '1', null, 'service_role', 'q', format($q$select count(*)::text from public.users where id = %L and profile_slug ~ '^zz-realty-group-[0-9a-f]{8}$'$q$, uc)) || E'\n';
  select old_slug into old_ann from private.profile_slug_backup where user_id = ua;
  out := out || pg_temp.t('A4 backup holds the old slug of Ann', 'true', null, 'service_role', 'q', format($q$select (%L = 'zz22-ann-zzaquux')::text$q$, old_ann)) || E'\n';
  out := out || pg_temp.t('A5 non-Latin name gets member-<hex>', '1', null, 'service_role', 'q', format($q$select count(*)::text from public.users where id = %L and profile_slug ~ '^(member|[^a-z0-9]*)-?[0-9a-f]{8}$|^member-[0-9a-f]{8}$' or (id = %L and profile_slug ~ '^[0-9a-f]{8}$')$q$, un, un)) || E'\n';
  select profile_slug into s1 from public.users where id = u2; select profile_slug into s2 from public.users where id = u3;
  out := out || pg_temp.t('A6 two people with the same display name (Sam Z.) get different slugs', 'true', null, 'service_role', 'q', format($q$select (%L <> %L)::text$q$, s1, s2)) || E'\n';
  insert into auth.users (id, email, raw_user_meta_data) values (unew,'zz22-new@example.invalid','{"first_name":"Nia","last_name":"Zznewlast"}');
  out := out || pg_temp.t('A7 a NEW sign-up after the change gets a display-name slug', '1', null, 'service_role', 'q', format($q$select count(*)::text from public.users where id = %L and profile_slug ~ '^nia-z-[0-9a-f]{8}$'$q$, unew)) || E'\n';
  out := out || pg_temp.t('A8 a signed-in user can NO LONGER write profile_slug', 'ERR:perm', ub, 'authenticated', 'd', format($q$update public.users set profile_slug = 'zz22-pick-my-own' where id = %L$q$, ub)) || E'\n';
  out := out || pg_temp.t('A9 client cannot read the backup table', 'ERR:perm', ub, 'authenticated', 'q', $q$select count(*)::text from private.profile_slug_backup$q$) || E'\n';
  out := out || pg_temp.t('A10 client cannot call make_profile_slug', 'ERR:perm', ub, 'authenticated', 'q', $q$select public.make_profile_slug('x', null)$q$) || E'\n';
  out := out || pg_temp.t('A11 others can still read someone elses slug (public column)', '1', ub, 'authenticated', 'q', format($q$select count(*)::text from public.users where id = %L and profile_slug is not null$q$, ua)) || E'\n';
  insert into public.listings (title, rent, host_id, host_name) values ('zz22 listing', 1000, ua, 'Ann Zzaquux') returning id into lid;
  insert into public.listings (title, rent, host_id, host_name) values ('zz22 listing2', 1000, ua, null) returning id into lid2;
  out := out || pg_temp.t('A12 listing host_name is forced to the host display name', 'Ann Z.', null, 'service_role', 'q', format($q$select host_name from public.listings where id = %L$q$, lid)) || E'\n';
  update public.listings set host_name = 'Evil Fullname' where id = lid;
  out := out || pg_temp.t('A13 an UPDATE of host_name cannot put a full name there', 'Ann Z.', null, 'service_role', 'q', format($q$select host_name from public.listings where id = %L$q$, lid)) || E'\n';
  out := out || pg_temp.t('A14 NULL host_name stays NULL', '1', null, 'service_role', 'q', format($q$select count(*)::text from public.listings where id = %L and host_name is null$q$, lid2)) || E'\n';
  -- ===== ROLLBACK =====
grant insert (profile_slug), update (profile_slug) on public.users to authenticated;
drop trigger if exists listings_set_host_name on public.listings;
drop function if exists public.listings_set_host_name();

update public.users u
   set profile_slug = b.old_slug
  from private.profile_slug_backup b
 where u.id = b.user_id and b.old_slug is not null
   and not exists (select 1 from public.users x where x.profile_slug = b.old_slug and x.id <> u.id);

create or replace function public.generate_profile_slug()
returns trigger
language plpgsql
as $function$
DECLARE base_slug TEXT; final_slug TEXT; counter INTEGER := 0;
BEGIN
  IF NEW.profile_slug IS NULL AND NEW.full_name IS NOT NULL THEN
    base_slug := lower(regexp_replace(NEW.full_name, '[^a-zA-Z0-9]', '-', 'g'));
    base_slug := regexp_replace(base_slug, '-+', '-', 'g');
    base_slug := trim(both '-' from base_slug);
    final_slug := base_slug;
    WHILE EXISTS (SELECT 1 FROM public.users WHERE profile_slug = final_slug AND id != NEW.id) LOOP
      counter := counter + 1; final_slug := base_slug || '-' || counter;
    END LOOP;
    NEW.profile_slug := final_slug;
  END IF;
  RETURN NEW;
END;
$function$;

drop function if exists public.make_profile_slug(text, uuid);

  out := out || pg_temp.t('R1 after rollback Ann has the old slug back', 'zz22-ann-zzaquux', null, 'service_role', 'q', format($q$select profile_slug from public.users where id = %L$q$, ua)) || E'\n';
  insert into public.listings (title, rent, host_id, host_name) values ('zz22 listing3', 1000, ua, 'Raw Name') returning id into lid;
  out := out || pg_temp.t('R2 after rollback the listings trigger is gone (raw host_name kept)', 'Raw Name', null, 'service_role', 'q', format($q$select host_name from public.listings where id = %L$q$, lid)) || E'\n';
  out := out || pg_temp.t('R3 after rollback the client may write profile_slug again', '1', ub, 'authenticated', 'd', format($q$update public.users set profile_slug = 'zz22-bob-again' where id = %L$q$, ub)) || E'\n';

  raise exception 'RESULT%', E'\n' || out;
end
$outer$;
