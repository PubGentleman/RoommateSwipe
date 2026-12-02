-- 52_roommate_gender_filter_rpc.test_always_aborts.sql
-- ALWAYS-ABORTING TEST for draft 52 (server-side roommate gender filter RPC). Runs inside ONE DO block: temporary fixtures (auth.users via the real sign-up trigger chain), applies the draft DDL then its rollback,
-- tests as SET LOCAL ROLE anon/authenticated/service_role with simulated JWT claims, then RAISEs EXCEPTION so EVERYTHING is rolled back (nothing applied, nothing persisted).
-- Results come back in the error text ('RESULT' + one PASS/FAIL line per check). Needs drafts 15-18 applied (they are).
-- Baseline-count check plan (run AFTER, read-only): all 161 tables equal the latest counts snapshot in fixes/applied/.

do $outer$
declare
  uw uuid := gen_random_uuid(); um uuid := gen_random_uuid(); un uuid := gen_random_uuid(); uu uuid := gen_random_uuid(); ux uuid := gen_random_uuid(); uy uuid := gen_random_uuid(); uz uuid := gen_random_uuid(); uh uuid := gen_random_uuid(); ur uuid := gen_random_uuid(); ud uuid := gen_random_uuid(); uv uuid := gen_random_uuid(); ug uuid := gen_random_uuid(); ue uuid := gen_random_uuid(); uf uuid := gen_random_uuid(); gid uuid := gen_random_uuid(); tx text; big uuid[];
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
      res := coalesce(res, 'NULL');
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
    (uw,'zz52-w@example.invalid','{"first_name":"UW","last_name":"Zzw"}'),
    (um,'zz52-m@example.invalid','{"first_name":"UM","last_name":"Zzm"}'),
    (un,'zz52-n@example.invalid','{"first_name":"UN","last_name":"Zzn"}'),
    (uu,'zz52-u@example.invalid','{"first_name":"UU","last_name":"Zzu"}'),
    (ux,'zz52-x@example.invalid','{"first_name":"UX","last_name":"Zzx"}'),
    (uy,'zz52-y@example.invalid','{"first_name":"UY","last_name":"Zzy"}'),
    (uz,'zz52-z@example.invalid','{"first_name":"UZ","last_name":"Zzz"}'),
    (uh,'zz52-h@example.invalid','{"first_name":"UH","last_name":"Zzh"}'),
    (ur,'zz52-r@example.invalid','{"first_name":"UR","last_name":"Zzr"}'),
    (ud,'zz52-d@example.invalid','{"first_name":"UD","last_name":"Zzd"}'),
    (uv,'zz52-v@example.invalid','{"first_name":"UV","last_name":"Zzv"}'),
    (ug,'zz52-g@example.invalid','{"first_name":"UG","last_name":"Zzg"}'),
    (ue,'zz52-e@example.invalid','{"first_name":"UE","last_name":"Zze"}'),
    (uf,'zz52-f@example.invalid','{"first_name":"UF","last_name":"Zzf"}');
  update public.users set gender = 'woman' where id in (uw, ux, uz, uv, ud, ur, uh);
  update public.users set gender = 'Male' where id in (um, uy);
  update public.users set gender = 'nonbinary' where id = un;
  update public.users set gender = 'self_describe' where id = ug;
  update public.users set gender = 'prefer_not_to_say' where id = ue;
  update public.users set role = 'host' where id = uh;
  update public.users set account_restricted = true where id = ur;
  update public.users set is_deleted = true where id = ud;
  -- profiles: ux opted in female_only; uy opted in male_only; uz has a STORED female_only but did NOT opt in; uv (viewer) opted in female_only; uf (viewer, unknown gender) no preference
  insert into public.profiles (user_id, household_gender_preference, gender_filter_opt_in) values
    (uw,'any',false),(um,'any',false),(un,'any',false),(uu,'any',false),(ux,'female_only',true),(uy,'male_only',true),(uz,'female_only',false),
    (uh,'any',false),(ur,'any',false),(ud,'any',false),(uv,'female_only',true),(ug,'any',false),(ue,'any',false),(uf,'any',false) on conflict (user_id) do update
    set household_gender_preference = excluded.household_gender_preference, gender_filter_opt_in = excluded.gender_filter_opt_in;
  insert into public.groups (id, name, created_by) values (gid, 'zz52 group', uw);
  insert into public.group_members (group_id, user_id, status) values (gid, uw, 'active'), (gid, ux, 'active'), (gid, uy, 'left');
  perform set_config('request.jwt.claims', '', true);
  select array_agg(gen_random_uuid()) into big from generate_series(1, 201);
  out := out || pg_temp.t('B0 BASELINE: the RPC does not exist yet', 'ERR:missing', null, 'service_role', 'q', format($q$select count(*)::text from public.filter_roommate_candidates(array[%1$L::uuid])$q$, uw, um, un, uu, ux, uy, uz, uh, ur, ud, uv, ug, ue, uf, gid)) || E'\n';

  -- ===== DDL =====

create or replace function private.norm_self_gender(v text) returns text
 language sql immutable set search_path to ''
as $function$
  select case lower(regexp_replace(btrim(coalesce(v, '')), '[\s-]+', '_', 'g'))
    when 'female' then 'woman' when 'woman' then 'woman' when 'f' then 'woman'
    when 'male' then 'man' when 'man' then 'man' when 'm' then 'man'
    when 'other' then 'nonbinary' when 'nonbinary' then 'nonbinary' when 'non_binary' then 'nonbinary' when 'enby' then 'nonbinary'
    when 'self_describe' then 'self_describe' when 'self_described' then 'self_describe'
    when 'prefer_not_to_say' then 'prefer_not_to_say'
    else null end
$function$;

create or replace function private.norm_gender_pref(v text) returns text
 language sql immutable set search_path to ''
as $function$
  select case when v in ('female_only', 'male_only', 'same_gender', 'women_and_nonbinary') then v else 'any' end
$function$;

create or replace function private.gender_pref_allows(pref text, own text, cand text) returns boolean
 language sql immutable set search_path to ''
as $function$
  select case
    when pref = 'any' then true
    when cand is null or cand in ('prefer_not_to_say', 'self_describe') then null
    when pref = 'female_only' then cand = 'woman'
    when pref = 'male_only' then cand = 'man'
    when pref = 'women_and_nonbinary' then cand in ('woman', 'nonbinary')
    when pref = 'same_gender' then case when own is null then null else cand = own end
    else null end
$function$;

create or replace function private.roommate_pair_gender_ok(a_opt boolean, a_pref text, a_gender text, b_opt boolean, b_pref text, b_gender text) returns boolean
 language sql immutable set search_path to ''
as $function$
  select (not (coalesce(a_opt, false) and a_pref <> 'any') or coalesce(private.gender_pref_allows(a_pref, a_gender, b_gender), false))
     and (not (coalesce(b_opt, false) and b_pref <> 'any') or coalesce(private.gender_pref_allows(b_pref, b_gender, a_gender), false))
$function$;

create or replace function public.filter_roommate_candidates(p_candidate_ids uuid[], p_group_id uuid default null, p_viewer_pref text default null)
 returns setof uuid
 language plpgsql
 stable
 security definer
 set search_path to ''
as $function$
declare
  me uuid := (select auth.uid());
begin
  if me is null or p_candidate_ids is null or cardinality(p_candidate_ids) = 0 then
    return;
  end if;
  if cardinality(p_candidate_ids) > 200 then
    raise exception 'too_many_candidates' using errcode = '22023';
  end if;
  if p_group_id is not null and not exists (
    select 1 from public.group_members gm where gm.group_id = p_group_id and gm.user_id = me and gm.status = 'active'
  ) then
    return;
  end if;

  return query
  with member_ids as (
    select me as id
    union
    select gm.user_id from public.group_members gm
     where p_group_id is not null and gm.group_id = p_group_id and gm.status = 'active'
  ),
  m as (
    select u.id,
           private.norm_self_gender(u.gender) as g,
           case when u.id = me and p_viewer_pref is not null then private.norm_gender_pref(p_viewer_pref) <> 'any'
                else coalesce(p.gender_filter_opt_in, private.norm_gender_pref(p.household_gender_preference) <> 'any') end as opt,
           case when u.id = me and p_viewer_pref is not null then private.norm_gender_pref(p_viewer_pref)
                else private.norm_gender_pref(p.household_gender_preference) end as pref
      from member_ids mi
      join public.users u on u.id = mi.id
      left join public.profiles p on p.user_id = u.id
  ),
  c as (
    select u.id,
           private.norm_self_gender(u.gender) as g,
           coalesce(p.gender_filter_opt_in, private.norm_gender_pref(p.household_gender_preference) <> 'any') as opt,
           private.norm_gender_pref(p.household_gender_preference) as pref
      from public.users u
      left join public.profiles p on p.user_id = u.id
     where u.id = any (p_candidate_ids)
       and u.id <> me
       and not exists (select 1 from member_ids mi where mi.id = u.id)
       and u.role = 'renter'
       and not coalesce(u.is_deleted, false)
       and not coalesce(u.account_restricted, false)
  )
  select c.id
    from c
   where not exists (
     select 1 from m where not private.roommate_pair_gender_ok(m.opt, m.pref, m.g, c.opt, c.pref, c.g)
   );
end;
$function$;

revoke all on function private.norm_self_gender(text), private.norm_gender_pref(text), private.gender_pref_allows(text, text, text),
  private.roommate_pair_gender_ok(boolean, text, text, boolean, text, text) from public, anon, authenticated;
revoke all on function public.filter_roommate_candidates(uuid[], uuid, text) from public, anon;
grant execute on function public.filter_roommate_candidates(uuid[], uuid, text) to authenticated, service_role;

  select (select string_agg(r||'=>'||coalesce(private.norm_self_gender(r),'null'),'|' order by i) from unnest(array['Female','woman','F','male','Man','m','other','Non binary','non-binary','enby','self-describe','self_described','Prefer not to say','prefer_not_to_say',' m ','','xyz']) with ordinality t(r,i)) into tx;
  out := out || case when tx = $x$Female=>woman|woman=>woman|F=>woman|male=>man|Man=>man|m=>man|other=>nonbinary|Non binary=>nonbinary|non-binary=>nonbinary|enby=>nonbinary|self-describe=>self_describe|self_described=>self_describe|Prefer not to say=>prefer_not_to_say|prefer_not_to_say=>prefer_not_to_say| m =>man|=>null|xyz=>null$x$ then 'PASS ' else 'FAIL ' end || 'P1 PARITY normalizeSelfGender (17 raw inputs) = SQL norm_self_gender' || E'\n';
  select (select string_agg(r||'=>'||private.norm_gender_pref(r),'|' order by i) from unnest(array['any','female_only','male_only','same_gender','women_and_nonbinary','Female_Only','','bogus']) with ordinality t(r,i)) into tx;
  out := out || case when tx = $x$any=>any|female_only=>female_only|male_only=>male_only|same_gender=>same_gender|women_and_nonbinary=>women_and_nonbinary|Female_Only=>any|=>any|bogus=>any$x$ then 'PASS ' else 'FAIL ' end || 'P2 PARITY normalizeGenderPreference (8 inputs) = SQL norm_gender_pref' || E'\n';
  select (select string_agg(p||'/'||coalesce(o,'null')||'/'||coalesce(c,'null')||'='||coalesce(private.gender_pref_allows(p,o,c)::text,'null'),'|' order by i,j,k) from unnest(array['any','female_only','male_only','same_gender','women_and_nonbinary']) with ordinality a(p,i), unnest(array[null,'woman','man','nonbinary','self_describe','prefer_not_to_say']::text[]) with ordinality b(o,j), unnest(array[null,'woman','man','nonbinary','self_describe','prefer_not_to_say']::text[]) with ordinality e(c,k)) into tx;
  out := out || case when tx = $x$any/null/null=true|any/null/woman=true|any/null/man=true|any/null/nonbinary=true|any/null/self_describe=true|any/null/prefer_not_to_say=true|any/woman/null=true|any/woman/woman=true|any/woman/man=true|any/woman/nonbinary=true|any/woman/self_describe=true|any/woman/prefer_not_to_say=true|any/man/null=true|any/man/woman=true|any/man/man=true|any/man/nonbinary=true|any/man/self_describe=true|any/man/prefer_not_to_say=true|any/nonbinary/null=true|any/nonbinary/woman=true|any/nonbinary/man=true|any/nonbinary/nonbinary=true|any/nonbinary/self_describe=true|any/nonbinary/prefer_not_to_say=true|any/self_describe/null=true|any/self_describe/woman=true|any/self_describe/man=true|any/self_describe/nonbinary=true|any/self_describe/self_describe=true|any/self_describe/prefer_not_to_say=true|any/prefer_not_to_say/null=true|any/prefer_not_to_say/woman=true|any/prefer_not_to_say/man=true|any/prefer_not_to_say/nonbinary=true|any/prefer_not_to_say/self_describe=true|any/prefer_not_to_say/prefer_not_to_say=true|female_only/null/null=null|female_only/null/woman=true|female_only/null/man=false|female_only/null/nonbinary=false|female_only/null/self_describe=null|female_only/null/prefer_not_to_say=null|female_only/woman/null=null|female_only/woman/woman=true|female_only/woman/man=false|female_only/woman/nonbinary=false|female_only/woman/self_describe=null|female_only/woman/prefer_not_to_say=null|female_only/man/null=null|female_only/man/woman=true|female_only/man/man=false|female_only/man/nonbinary=false|female_only/man/self_describe=null|female_only/man/prefer_not_to_say=null|female_only/nonbinary/null=null|female_only/nonbinary/woman=true|female_only/nonbinary/man=false|female_only/nonbinary/nonbinary=false|female_only/nonbinary/self_describe=null|female_only/nonbinary/prefer_not_to_say=null|female_only/self_describe/null=null|female_only/self_describe/woman=true|female_only/self_describe/man=false|female_only/self_describe/nonbinary=false|female_only/self_describe/self_describe=null|female_only/self_describe/prefer_not_to_say=null|female_only/prefer_not_to_say/null=null|female_only/prefer_not_to_say/woman=true|female_only/prefer_not_to_say/man=false|female_only/prefer_not_to_say/nonbinary=false|female_only/prefer_not_to_say/self_describe=null|female_only/prefer_not_to_say/prefer_not_to_say=null|male_only/null/null=null|male_only/null/woman=false|male_only/null/man=true|male_only/null/nonbinary=false|male_only/null/self_describe=null|male_only/null/prefer_not_to_say=null|male_only/woman/null=null|male_only/woman/woman=false|male_only/woman/man=true|male_only/woman/nonbinary=false|male_only/woman/self_describe=null|male_only/woman/prefer_not_to_say=null|male_only/man/null=null|male_only/man/woman=false|male_only/man/man=true|male_only/man/nonbinary=false|male_only/man/self_describe=null|male_only/man/prefer_not_to_say=null|male_only/nonbinary/null=null|male_only/nonbinary/woman=false|male_only/nonbinary/man=true|male_only/nonbinary/nonbinary=false|male_only/nonbinary/self_describe=null|male_only/nonbinary/prefer_not_to_say=null|male_only/self_describe/null=null|male_only/self_describe/woman=false|male_only/self_describe/man=true|male_only/self_describe/nonbinary=false|male_only/self_describe/self_describe=null|male_only/self_describe/prefer_not_to_say=null|male_only/prefer_not_to_say/null=null|male_only/prefer_not_to_say/woman=false|male_only/prefer_not_to_say/man=true|male_only/prefer_not_to_say/nonbinary=false|male_only/prefer_not_to_say/self_describe=null|male_only/prefer_not_to_say/prefer_not_to_say=null|same_gender/null/null=null|same_gender/null/woman=null|same_gender/null/man=null|same_gender/null/nonbinary=null|same_gender/null/self_describe=null|same_gender/null/prefer_not_to_say=null|same_gender/woman/null=null|same_gender/woman/woman=true|same_gender/woman/man=false|same_gender/woman/nonbinary=false|same_gender/woman/self_describe=null|same_gender/woman/prefer_not_to_say=null|same_gender/man/null=null|same_gender/man/woman=false|same_gender/man/man=true|same_gender/man/nonbinary=false|same_gender/man/self_describe=null|same_gender/man/prefer_not_to_say=null|same_gender/nonbinary/null=null|same_gender/nonbinary/woman=false|same_gender/nonbinary/man=false|same_gender/nonbinary/nonbinary=true|same_gender/nonbinary/self_describe=null|same_gender/nonbinary/prefer_not_to_say=null|same_gender/self_describe/null=null|same_gender/self_describe/woman=false|same_gender/self_describe/man=false|same_gender/self_describe/nonbinary=false|same_gender/self_describe/self_describe=null|same_gender/self_describe/prefer_not_to_say=null|same_gender/prefer_not_to_say/null=null|same_gender/prefer_not_to_say/woman=false|same_gender/prefer_not_to_say/man=false|same_gender/prefer_not_to_say/nonbinary=false|same_gender/prefer_not_to_say/self_describe=null|same_gender/prefer_not_to_say/prefer_not_to_say=null|women_and_nonbinary/null/null=null|women_and_nonbinary/null/woman=true|women_and_nonbinary/null/man=false|women_and_nonbinary/null/nonbinary=true|women_and_nonbinary/null/self_describe=null|women_and_nonbinary/null/prefer_not_to_say=null|women_and_nonbinary/woman/null=null|women_and_nonbinary/woman/woman=true|women_and_nonbinary/woman/man=false|women_and_nonbinary/woman/nonbinary=true|women_and_nonbinary/woman/self_describe=null|women_and_nonbinary/woman/prefer_not_to_say=null|women_and_nonbinary/man/null=null|women_and_nonbinary/man/woman=true|women_and_nonbinary/man/man=false|women_and_nonbinary/man/nonbinary=true|women_and_nonbinary/man/self_describe=null|women_and_nonbinary/man/prefer_not_to_say=null|women_and_nonbinary/nonbinary/null=null|women_and_nonbinary/nonbinary/woman=true|women_and_nonbinary/nonbinary/man=false|women_and_nonbinary/nonbinary/nonbinary=true|women_and_nonbinary/nonbinary/self_describe=null|women_and_nonbinary/nonbinary/prefer_not_to_say=null|women_and_nonbinary/self_describe/null=null|women_and_nonbinary/self_describe/woman=true|women_and_nonbinary/self_describe/man=false|women_and_nonbinary/self_describe/nonbinary=true|women_and_nonbinary/self_describe/self_describe=null|women_and_nonbinary/self_describe/prefer_not_to_say=null|women_and_nonbinary/prefer_not_to_say/null=null|women_and_nonbinary/prefer_not_to_say/woman=true|women_and_nonbinary/prefer_not_to_say/man=false|women_and_nonbinary/prefer_not_to_say/nonbinary=true|women_and_nonbinary/prefer_not_to_say/self_describe=null|women_and_nonbinary/prefer_not_to_say/prefer_not_to_say=null$x$ then 'PASS ' else 'FAIL ' end || 'P3 PARITY genderPreferenceAllows full matrix (5 prefs x 6 x 6 = 180 cells) = SQL gender_pref_allows' || E'\n';
  out := out || pg_temp.t('V0 no preference: everyone active passes except those who opted in against a woman viewer (y) and non-renters (h host, r restricted, d deleted)', 'e,g,m,n,u,x,z', uw, 'authenticated', 'q', format($q$select coalesce(string_agg(x.n, ',' order by x.n), '') from (values (%1$L::uuid,'w'),(%2$L::uuid,'m'),(%3$L::uuid,'n'),(%4$L::uuid,'u'),(%5$L::uuid,'x'),(%6$L::uuid,'y'),(%7$L::uuid,'z'),(%8$L::uuid,'h'),(%9$L::uuid,'r'),(%10$L::uuid,'d'),(%11$L::uuid,'v'),(%12$L::uuid,'g'),(%13$L::uuid,'e'),(%14$L::uuid,'f')) x(id,n) where x.id in (select f from public.filter_roommate_candidates(array[%2$L::uuid,%3$L::uuid,%4$L::uuid,%5$L::uuid,%6$L::uuid,%7$L::uuid,%8$L::uuid,%9$L::uuid,%10$L::uuid,%12$L::uuid,%13$L::uuid], null, null) f)$q$, uw, um, un, uu, ux, uy, uz, uh, ur, ud, uv, ug, ue, uf, gid)) || E'\n';
  out := out || pg_temp.t('V1 override female_only: only KNOWN women (x, z); unknown, self_describe, prefer_not_to_say, nonbinary, men all hidden, no counts', 'x,z', uw, 'authenticated', 'q', format($q$select coalesce(string_agg(x.n, ',' order by x.n), '') from (values (%1$L::uuid,'w'),(%2$L::uuid,'m'),(%3$L::uuid,'n'),(%4$L::uuid,'u'),(%5$L::uuid,'x'),(%6$L::uuid,'y'),(%7$L::uuid,'z'),(%8$L::uuid,'h'),(%9$L::uuid,'r'),(%10$L::uuid,'d'),(%11$L::uuid,'v'),(%12$L::uuid,'g'),(%13$L::uuid,'e'),(%14$L::uuid,'f')) x(id,n) where x.id in (select f from public.filter_roommate_candidates(array[%2$L::uuid,%3$L::uuid,%4$L::uuid,%5$L::uuid,%6$L::uuid,%7$L::uuid,%8$L::uuid,%9$L::uuid,%10$L::uuid,%12$L::uuid,%13$L::uuid], null, 'female_only') f)$q$, uw, um, un, uu, ux, uy, uz, uh, ur, ud, uv, ug, ue, uf, gid)) || E'\n';
  out := out || pg_temp.t('V2 override women_and_nonbinary: women and nonbinary (n, x, z)', 'n,x,z', uw, 'authenticated', 'q', format($q$select coalesce(string_agg(x.n, ',' order by x.n), '') from (values (%1$L::uuid,'w'),(%2$L::uuid,'m'),(%3$L::uuid,'n'),(%4$L::uuid,'u'),(%5$L::uuid,'x'),(%6$L::uuid,'y'),(%7$L::uuid,'z'),(%8$L::uuid,'h'),(%9$L::uuid,'r'),(%10$L::uuid,'d'),(%11$L::uuid,'v'),(%12$L::uuid,'g'),(%13$L::uuid,'e'),(%14$L::uuid,'f')) x(id,n) where x.id in (select f from public.filter_roommate_candidates(array[%2$L::uuid,%3$L::uuid,%4$L::uuid,%5$L::uuid,%6$L::uuid,%7$L::uuid,%8$L::uuid,%9$L::uuid,%10$L::uuid,%12$L::uuid,%13$L::uuid], null, 'women_and_nonbinary') f)$q$, uw, um, un, uu, ux, uy, uz, uh, ur, ud, uv, ug, ue, uf, gid)) || E'\n';
  out := out || pg_temp.t('V3 override male_only: only m (y excluded by its own opt-in against a woman)', 'm', uw, 'authenticated', 'q', format($q$select coalesce(string_agg(x.n, ',' order by x.n), '') from (values (%1$L::uuid,'w'),(%2$L::uuid,'m'),(%3$L::uuid,'n'),(%4$L::uuid,'u'),(%5$L::uuid,'x'),(%6$L::uuid,'y'),(%7$L::uuid,'z'),(%8$L::uuid,'h'),(%9$L::uuid,'r'),(%10$L::uuid,'d'),(%11$L::uuid,'v'),(%12$L::uuid,'g'),(%13$L::uuid,'e'),(%14$L::uuid,'f')) x(id,n) where x.id in (select f from public.filter_roommate_candidates(array[%2$L::uuid,%3$L::uuid,%4$L::uuid,%5$L::uuid,%6$L::uuid,%7$L::uuid,%8$L::uuid,%9$L::uuid,%10$L::uuid,%12$L::uuid,%13$L::uuid], null, 'male_only') f)$q$, uw, um, un, uu, ux, uy, uz, uh, ur, ud, uv, ug, ue, uf, gid)) || E'\n';
  out := out || pg_temp.t('V4 override same_gender (viewer is a woman): x, z', 'x,z', uw, 'authenticated', 'q', format($q$select coalesce(string_agg(x.n, ',' order by x.n), '') from (values (%1$L::uuid,'w'),(%2$L::uuid,'m'),(%3$L::uuid,'n'),(%4$L::uuid,'u'),(%5$L::uuid,'x'),(%6$L::uuid,'y'),(%7$L::uuid,'z'),(%8$L::uuid,'h'),(%9$L::uuid,'r'),(%10$L::uuid,'d'),(%11$L::uuid,'v'),(%12$L::uuid,'g'),(%13$L::uuid,'e'),(%14$L::uuid,'f')) x(id,n) where x.id in (select f from public.filter_roommate_candidates(array[%2$L::uuid,%3$L::uuid,%4$L::uuid,%5$L::uuid,%6$L::uuid,%7$L::uuid,%8$L::uuid,%9$L::uuid,%10$L::uuid,%12$L::uuid,%13$L::uuid], null, 'same_gender') f)$q$, uw, um, un, uu, ux, uy, uz, uh, ur, ud, uv, ug, ue, uf, gid)) || E'\n';
  out := out || pg_temp.t('V5 override any: same as no preference', 'e,g,m,n,u,x,z', uw, 'authenticated', 'q', format($q$select coalesce(string_agg(x.n, ',' order by x.n), '') from (values (%1$L::uuid,'w'),(%2$L::uuid,'m'),(%3$L::uuid,'n'),(%4$L::uuid,'u'),(%5$L::uuid,'x'),(%6$L::uuid,'y'),(%7$L::uuid,'z'),(%8$L::uuid,'h'),(%9$L::uuid,'r'),(%10$L::uuid,'d'),(%11$L::uuid,'v'),(%12$L::uuid,'g'),(%13$L::uuid,'e'),(%14$L::uuid,'f')) x(id,n) where x.id in (select f from public.filter_roommate_candidates(array[%2$L::uuid,%3$L::uuid,%4$L::uuid,%5$L::uuid,%6$L::uuid,%7$L::uuid,%8$L::uuid,%9$L::uuid,%10$L::uuid,%12$L::uuid,%13$L::uuid], null, 'any') f)$q$, uw, um, un, uu, ux, uy, uz, uh, ur, ud, uv, ug, ue, uf, gid)) || E'\n';
  out := out || pg_temp.t('V6 junk override is treated as any (no error, nothing filtered)', 'e,g,m,n,u,x,z', uw, 'authenticated', 'q', format($q$select coalesce(string_agg(x.n, ',' order by x.n), '') from (values (%1$L::uuid,'w'),(%2$L::uuid,'m'),(%3$L::uuid,'n'),(%4$L::uuid,'u'),(%5$L::uuid,'x'),(%6$L::uuid,'y'),(%7$L::uuid,'z'),(%8$L::uuid,'h'),(%9$L::uuid,'r'),(%10$L::uuid,'d'),(%11$L::uuid,'v'),(%12$L::uuid,'g'),(%13$L::uuid,'e'),(%14$L::uuid,'f')) x(id,n) where x.id in (select f from public.filter_roommate_candidates(array[%2$L::uuid,%3$L::uuid,%4$L::uuid,%5$L::uuid,%6$L::uuid,%7$L::uuid,%8$L::uuid,%9$L::uuid,%10$L::uuid,%12$L::uuid,%13$L::uuid], null, 'Female_Only') f)$q$, uw, um, un, uu, ux, uy, uz, uh, ur, ud, uv, ug, ue, uf, gid)) || E'\n';
  out := out || pg_temp.t('V7 the override is NOT stored (profile preference still any)', 'any', null, 'service_role', 'q', format($q$select household_gender_preference from public.profiles where user_id = %1$L$q$, uw, um, un, uu, ux, uy, uz, uh, ur, ud, uv, ug, ue, uf, gid)) || E'\n';
  out := out || pg_temp.t('S1 stored opted-in female_only viewer (uv): x, z only', 'x,z', uv, 'authenticated', 'q', format($q$select coalesce(string_agg(x.n, ',' order by x.n), '') from (values (%1$L::uuid,'w'),(%2$L::uuid,'m'),(%3$L::uuid,'n'),(%4$L::uuid,'u'),(%5$L::uuid,'x'),(%6$L::uuid,'y'),(%7$L::uuid,'z'),(%8$L::uuid,'h'),(%9$L::uuid,'r'),(%10$L::uuid,'d'),(%11$L::uuid,'v'),(%12$L::uuid,'g'),(%13$L::uuid,'e'),(%14$L::uuid,'f')) x(id,n) where x.id in (select f from public.filter_roommate_candidates(array[%2$L::uuid,%3$L::uuid,%4$L::uuid,%5$L::uuid,%6$L::uuid,%7$L::uuid,%8$L::uuid,%9$L::uuid,%10$L::uuid,%12$L::uuid,%13$L::uuid], null, null) f)$q$, uw, um, un, uu, ux, uy, uz, uh, ur, ud, uv, ug, ue, uf, gid)) || E'\n';
  out := out || pg_temp.t('S2 stored female_only but NOT opted in (uz as viewer): preference not applied; y excludes a woman viewer', 'e,g,m,n,u,x', uz, 'authenticated', 'q', format($q$select coalesce(string_agg(x.n, ',' order by x.n), '') from (values (%1$L::uuid,'w'),(%2$L::uuid,'m'),(%3$L::uuid,'n'),(%4$L::uuid,'u'),(%5$L::uuid,'x'),(%6$L::uuid,'y'),(%7$L::uuid,'z'),(%8$L::uuid,'h'),(%9$L::uuid,'r'),(%10$L::uuid,'d'),(%11$L::uuid,'v'),(%12$L::uuid,'g'),(%13$L::uuid,'e'),(%14$L::uuid,'f')) x(id,n) where x.id in (select f from public.filter_roommate_candidates(array[%2$L::uuid,%3$L::uuid,%4$L::uuid,%5$L::uuid,%6$L::uuid,%7$L::uuid,%8$L::uuid,%9$L::uuid,%10$L::uuid,%12$L::uuid,%13$L::uuid], null, null) f)$q$, uw, um, un, uu, ux, uy, uz, uh, ur, ud, uv, ug, ue, uf, gid)) || E'\n';
  out := out || pg_temp.t('R1 viewer with NO gender (uf): opted-in candidates x and y are hidden (unknown viewer does not pass), others pass', 'e,g,m,n,u,z', uf, 'authenticated', 'q', format($q$select coalesce(string_agg(x.n, ',' order by x.n), '') from (values (%1$L::uuid,'w'),(%2$L::uuid,'m'),(%3$L::uuid,'n'),(%4$L::uuid,'u'),(%5$L::uuid,'x'),(%6$L::uuid,'y'),(%7$L::uuid,'z'),(%8$L::uuid,'h'),(%9$L::uuid,'r'),(%10$L::uuid,'d'),(%11$L::uuid,'v'),(%12$L::uuid,'g'),(%13$L::uuid,'e'),(%14$L::uuid,'f')) x(id,n) where x.id in (select f from public.filter_roommate_candidates(array[%2$L::uuid,%3$L::uuid,%4$L::uuid,%5$L::uuid,%6$L::uuid,%7$L::uuid,%8$L::uuid,%9$L::uuid,%10$L::uuid,%12$L::uuid,%13$L::uuid], null, null) f)$q$, uw, um, un, uu, ux, uy, uz, uh, ur, ud, uv, ug, ue, uf, gid)) || E'\n';
  out := out || pg_temp.t('R2 viewer = man (um): x (female_only) hidden, y (male_only) shown', 'e,g,n,u,y,z', um, 'authenticated', 'q', format($q$select coalesce(string_agg(x.n, ',' order by x.n), '') from (values (%1$L::uuid,'w'),(%2$L::uuid,'m'),(%3$L::uuid,'n'),(%4$L::uuid,'u'),(%5$L::uuid,'x'),(%6$L::uuid,'y'),(%7$L::uuid,'z'),(%8$L::uuid,'h'),(%9$L::uuid,'r'),(%10$L::uuid,'d'),(%11$L::uuid,'v'),(%12$L::uuid,'g'),(%13$L::uuid,'e'),(%14$L::uuid,'f')) x(id,n) where x.id in (select f from public.filter_roommate_candidates(array[%2$L::uuid,%3$L::uuid,%4$L::uuid,%5$L::uuid,%6$L::uuid,%7$L::uuid,%8$L::uuid,%9$L::uuid,%10$L::uuid,%12$L::uuid,%13$L::uuid], null, null) f)$q$, uw, um, un, uu, ux, uy, uz, uh, ur, ud, uv, ug, ue, uf, gid)) || E'\n';
  out := out || pg_temp.t('R3 viewer = nonbinary (un): x and y both hidden', 'e,g,m,u,z', un, 'authenticated', 'q', format($q$select coalesce(string_agg(x.n, ',' order by x.n), '') from (values (%1$L::uuid,'w'),(%2$L::uuid,'m'),(%3$L::uuid,'n'),(%4$L::uuid,'u'),(%5$L::uuid,'x'),(%6$L::uuid,'y'),(%7$L::uuid,'z'),(%8$L::uuid,'h'),(%9$L::uuid,'r'),(%10$L::uuid,'d'),(%11$L::uuid,'v'),(%12$L::uuid,'g'),(%13$L::uuid,'e'),(%14$L::uuid,'f')) x(id,n) where x.id in (select f from public.filter_roommate_candidates(array[%2$L::uuid,%3$L::uuid,%4$L::uuid,%5$L::uuid,%6$L::uuid,%7$L::uuid,%8$L::uuid,%9$L::uuid,%10$L::uuid,%12$L::uuid,%13$L::uuid], null, null) f)$q$, uw, um, un, uu, ux, uy, uz, uh, ur, ud, uv, ug, ue, uf, gid)) || E'\n';
  out := out || pg_temp.t('G1 caller uw, group: ux opted female_only so only KNOWN women pass for the whole group (z)', 'z', uw, 'authenticated', 'q', format($q$select coalesce(string_agg(x.n, ',' order by x.n), '') from (values (%1$L::uuid,'w'),(%2$L::uuid,'m'),(%3$L::uuid,'n'),(%4$L::uuid,'u'),(%5$L::uuid,'x'),(%6$L::uuid,'y'),(%7$L::uuid,'z'),(%8$L::uuid,'h'),(%9$L::uuid,'r'),(%10$L::uuid,'d'),(%11$L::uuid,'v'),(%12$L::uuid,'g'),(%13$L::uuid,'e'),(%14$L::uuid,'f')) x(id,n) where x.id in (select f from public.filter_roommate_candidates(array[%2$L::uuid,%3$L::uuid,%4$L::uuid,%5$L::uuid,%6$L::uuid,%7$L::uuid,%8$L::uuid,%9$L::uuid,%10$L::uuid,%12$L::uuid,%13$L::uuid], %15$L::uuid, null) f)$q$, uw, um, un, uu, ux, uy, uz, uh, ur, ud, uv, ug, ue, uf, gid)) || E'\n';
  out := out || pg_temp.t('G1b same call but p_group_id = null (deck rules): x passes too', 'e,g,m,n,u,x,z', uw, 'authenticated', 'q', format($q$select coalesce(string_agg(x.n, ',' order by x.n), '') from (values (%1$L::uuid,'w'),(%2$L::uuid,'m'),(%3$L::uuid,'n'),(%4$L::uuid,'u'),(%5$L::uuid,'x'),(%6$L::uuid,'y'),(%7$L::uuid,'z'),(%8$L::uuid,'h'),(%9$L::uuid,'r'),(%10$L::uuid,'d'),(%11$L::uuid,'v'),(%12$L::uuid,'g'),(%13$L::uuid,'e'),(%14$L::uuid,'f')) x(id,n) where x.id in (select f from public.filter_roommate_candidates(array[%2$L::uuid,%3$L::uuid,%4$L::uuid,%5$L::uuid,%6$L::uuid,%7$L::uuid,%8$L::uuid,%9$L::uuid,%10$L::uuid,%12$L::uuid,%13$L::uuid], null, null) f)$q$, uw, um, un, uu, ux, uy, uz, uh, ur, ud, uv, ug, ue, uf, gid)) || E'\n';
  out := out || pg_temp.t('G2 a NON-member passing the group id gets nothing back (cannot probe a group)', '', um, 'authenticated', 'q', format($q$select coalesce(string_agg(x.n, ',' order by x.n), '') from (values (%1$L::uuid,'w'),(%2$L::uuid,'m'),(%3$L::uuid,'n'),(%4$L::uuid,'u'),(%5$L::uuid,'x'),(%6$L::uuid,'y'),(%7$L::uuid,'z'),(%8$L::uuid,'h'),(%9$L::uuid,'r'),(%10$L::uuid,'d'),(%11$L::uuid,'v'),(%12$L::uuid,'g'),(%13$L::uuid,'e'),(%14$L::uuid,'f')) x(id,n) where x.id in (select f from public.filter_roommate_candidates(array[%2$L::uuid,%3$L::uuid,%4$L::uuid,%5$L::uuid,%6$L::uuid,%7$L::uuid,%8$L::uuid,%9$L::uuid,%10$L::uuid,%12$L::uuid,%13$L::uuid], %15$L::uuid, null) f)$q$, uw, um, un, uu, ux, uy, uz, uh, ur, ud, uv, ug, ue, uf, gid)) || E'\n';
  out := out || pg_temp.t('G3 a former member (uy status left) gets nothing back', '', uy, 'authenticated', 'q', format($q$select coalesce(string_agg(x.n, ',' order by x.n), '') from (values (%1$L::uuid,'w'),(%2$L::uuid,'m'),(%3$L::uuid,'n'),(%4$L::uuid,'u'),(%5$L::uuid,'x'),(%6$L::uuid,'y'),(%7$L::uuid,'z'),(%8$L::uuid,'h'),(%9$L::uuid,'r'),(%10$L::uuid,'d'),(%11$L::uuid,'v'),(%12$L::uuid,'g'),(%13$L::uuid,'e'),(%14$L::uuid,'f')) x(id,n) where x.id in (select f from public.filter_roommate_candidates(array[%2$L::uuid,%3$L::uuid,%4$L::uuid,%5$L::uuid,%6$L::uuid,%7$L::uuid,%8$L::uuid,%9$L::uuid,%10$L::uuid,%12$L::uuid,%13$L::uuid], %15$L::uuid, null) f)$q$, uw, um, un, uu, ux, uy, uz, uh, ur, ud, uv, ug, ue, uf, gid)) || E'\n';
  out := out || pg_temp.t('G4 caller ux (member) with group: same all-pairs rule, only z', 'z', ux, 'authenticated', 'q', format($q$select coalesce(string_agg(x.n, ',' order by x.n), '') from (values (%1$L::uuid,'w'),(%2$L::uuid,'m'),(%3$L::uuid,'n'),(%4$L::uuid,'u'),(%5$L::uuid,'x'),(%6$L::uuid,'y'),(%7$L::uuid,'z'),(%8$L::uuid,'h'),(%9$L::uuid,'r'),(%10$L::uuid,'d'),(%11$L::uuid,'v'),(%12$L::uuid,'g'),(%13$L::uuid,'e'),(%14$L::uuid,'f')) x(id,n) where x.id in (select f from public.filter_roommate_candidates(array[%2$L::uuid,%3$L::uuid,%4$L::uuid,%5$L::uuid,%6$L::uuid,%7$L::uuid,%8$L::uuid,%9$L::uuid,%10$L::uuid,%12$L::uuid,%13$L::uuid], %15$L::uuid, null) f)$q$, uw, um, un, uu, ux, uy, uz, uh, ur, ud, uv, ug, ue, uf, gid)) || E'\n';
  out := out || pg_temp.t('G5 existing active group members are never returned as candidates', '', uw, 'authenticated', 'q', format($q$select coalesce(string_agg(x.n, ',' order by x.n), '') from (values (%1$L::uuid,'w'),(%2$L::uuid,'m'),(%3$L::uuid,'n'),(%4$L::uuid,'u'),(%5$L::uuid,'x'),(%6$L::uuid,'y'),(%7$L::uuid,'z'),(%8$L::uuid,'h'),(%9$L::uuid,'r'),(%10$L::uuid,'d'),(%11$L::uuid,'v'),(%12$L::uuid,'g'),(%13$L::uuid,'e'),(%14$L::uuid,'f')) x(id,n) where x.id in (select f from public.filter_roommate_candidates(array[%5$L::uuid], %15$L::uuid, null) f)$q$, uw, um, un, uu, ux, uy, uz, uh, ur, ud, uv, ug, ue, uf, gid)) || E'\n';
  out := out || pg_temp.t('L1 non-renter/deleted/restricted candidates are never returned even with no preference (only h,r,d asked)', '', uw, 'authenticated', 'q', format($q$select coalesce(string_agg(x.n, ',' order by x.n), '') from (values (%1$L::uuid,'w'),(%2$L::uuid,'m'),(%3$L::uuid,'n'),(%4$L::uuid,'u'),(%5$L::uuid,'x'),(%6$L::uuid,'y'),(%7$L::uuid,'z'),(%8$L::uuid,'h'),(%9$L::uuid,'r'),(%10$L::uuid,'d'),(%11$L::uuid,'v'),(%12$L::uuid,'g'),(%13$L::uuid,'e'),(%14$L::uuid,'f')) x(id,n) where x.id in (select f from public.filter_roommate_candidates(array[%8$L::uuid,%9$L::uuid,%10$L::uuid], null, null) f)$q$, uw, um, un, uu, ux, uy, uz, uh, ur, ud, uv, ug, ue, uf, gid)) || E'\n';
  out := out || pg_temp.t('L2 the caller is never returned for themselves', '', uw, 'authenticated', 'q', format($q$select coalesce(string_agg(x.n, ',' order by x.n), '') from (values (%1$L::uuid,'w'),(%2$L::uuid,'m'),(%3$L::uuid,'n'),(%4$L::uuid,'u'),(%5$L::uuid,'x'),(%6$L::uuid,'y'),(%7$L::uuid,'z'),(%8$L::uuid,'h'),(%9$L::uuid,'r'),(%10$L::uuid,'d'),(%11$L::uuid,'v'),(%12$L::uuid,'g'),(%13$L::uuid,'e'),(%14$L::uuid,'f')) x(id,n) where x.id in (select f from public.filter_roommate_candidates(array[%1$L::uuid], null, null) f)$q$, uw, um, un, uu, ux, uy, uz, uh, ur, ud, uv, ug, ue, uf, gid)) || E'\n';
  out := out || pg_temp.t('L3 more than 200 ids is refused', '~ERR:22023:%', uw, 'authenticated', 'q', format($q$select count(*)::text from public.filter_roommate_candidates((select array_agg(gen_random_uuid()) from generate_series(1,201)))$q$, uw, um, un, uu, ux, uy, uz, uh, ur, ud, uv, ug, ue, uf, gid)) || E'\n';
  out := out || pg_temp.t('L4 empty or null list returns nothing', '0', uw, 'authenticated', 'q', format($q$select count(*)::text from public.filter_roommate_candidates(null)$q$, uw, um, un, uu, ux, uy, uz, uh, ur, ud, uv, ug, ue, uf, gid)) || E'\n';
  out := out || pg_temp.t('X1 anon cannot call the RPC', 'ERR:perm', null, 'anon', 'q', format($q$select count(*)::text from public.filter_roommate_candidates(array[%2$L::uuid])$q$, uw, um, un, uu, ux, uy, uz, uh, ur, ud, uv, ug, ue, uf, gid)) || E'\n';
  out := out || pg_temp.t('X2 service_role has no caller (auth.uid is null): returns nothing', '0', null, 'service_role', 'q', format($q$select count(*)::text from public.filter_roommate_candidates(array[%2$L::uuid])$q$, uw, um, un, uu, ux, uy, uz, uh, ur, ud, uv, ug, ue, uf, gid)) || E'\n';
  out := out || pg_temp.t('X3 a signed-in user cannot call the private helpers directly', 'ERR:perm', uw, 'authenticated', 'q', format($q$select private.gender_pref_allows('female_only','woman','woman')::text$q$, uw, um, un, uu, ux, uy, uz, uh, ur, ud, uv, ug, ue, uf, gid)) || E'\n';
  out := out || pg_temp.t('X4 the return type is uuid only (no gender, no reason, no count column)', 'uuid', uw, 'authenticated', 'q', format($q$select pg_catalog.format_type(p.prorettype, null) from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'filter_roommate_candidates'$q$, uw, um, un, uu, ux, uy, uz, uh, ur, ud, uv, ug, ue, uf, gid)) || E'\n';
  out := out || pg_temp.t('X5 the function body never touches listings or host tables', 'true', uw, 'authenticated', 'q', format($q$select (pg_get_functiondef('public.filter_roommate_candidates(uuid[],uuid,text)'::regprocedure) !~* '(listings|host_|preferred_tenant_gender|boosts)')::text$q$, uw, um, un, uu, ux, uy, uz, uh, ur, ud, uv, ug, ue, uf, gid)) || E'\n';
  out := out || pg_temp.t('X6 the function is SECURITY DEFINER with an empty search_path', 'true', uw, 'authenticated', 'q', format($q$select (p.prosecdef and position('search_path' in p.proconfig::text) > 0)::text from pg_catalog.pg_proc p where p.oid = 'public.filter_roommate_candidates(uuid[],uuid,text)'::regprocedure$q$, uw, um, un, uu, ux, uy, uz, uh, ur, ud, uv, ug, ue, uf, gid)) || E'\n';

  -- ===== DDL =====
revoke select (gender) on public.users from anon, authenticated;

  out := out || pg_temp.t('I0 after draft 37 a client cannot read users.gender', 'ERR:perm', uw, 'authenticated', 'q', format($q$select gender from public.users where id = %2$L$q$, uw, um, un, uu, ux, uy, uz, uh, ur, ud, uv, ug, ue, uf, gid)) || E'\n';
  out := out || pg_temp.t('I1 after draft 37 the RPC still filters: override female_only gives x, z (it reads gender as the function owner)', 'x,z', uw, 'authenticated', 'q', format($q$select coalesce(string_agg(x.n, ',' order by x.n), '') from (values (%1$L::uuid,'w'),(%2$L::uuid,'m'),(%3$L::uuid,'n'),(%4$L::uuid,'u'),(%5$L::uuid,'x'),(%6$L::uuid,'y'),(%7$L::uuid,'z'),(%8$L::uuid,'h'),(%9$L::uuid,'r'),(%10$L::uuid,'d'),(%11$L::uuid,'v'),(%12$L::uuid,'g'),(%13$L::uuid,'e'),(%14$L::uuid,'f')) x(id,n) where x.id in (select f from public.filter_roommate_candidates(array[%2$L::uuid,%3$L::uuid,%4$L::uuid,%5$L::uuid,%6$L::uuid,%7$L::uuid,%8$L::uuid,%9$L::uuid,%10$L::uuid,%12$L::uuid,%13$L::uuid], null, 'female_only') f)$q$, uw, um, un, uu, ux, uy, uz, uh, ur, ud, uv, ug, ue, uf, gid)) || E'\n';
  out := out || pg_temp.t('I2 after draft 37 reciprocal rule still works for viewer uf (no gender)', 'e,g,m,n,u,z', uf, 'authenticated', 'q', format($q$select coalesce(string_agg(x.n, ',' order by x.n), '') from (values (%1$L::uuid,'w'),(%2$L::uuid,'m'),(%3$L::uuid,'n'),(%4$L::uuid,'u'),(%5$L::uuid,'x'),(%6$L::uuid,'y'),(%7$L::uuid,'z'),(%8$L::uuid,'h'),(%9$L::uuid,'r'),(%10$L::uuid,'d'),(%11$L::uuid,'v'),(%12$L::uuid,'g'),(%13$L::uuid,'e'),(%14$L::uuid,'f')) x(id,n) where x.id in (select f from public.filter_roommate_candidates(array[%2$L::uuid,%3$L::uuid,%4$L::uuid,%5$L::uuid,%6$L::uuid,%7$L::uuid,%8$L::uuid,%9$L::uuid,%10$L::uuid,%12$L::uuid,%13$L::uuid], null, null) f)$q$, uw, um, un, uu, ux, uy, uz, uh, ur, ud, uv, ug, ue, uf, gid)) || E'\n';
  out := out || pg_temp.t('I3 after draft 37 group rule still works', 'z', uw, 'authenticated', 'q', format($q$select coalesce(string_agg(x.n, ',' order by x.n), '') from (values (%1$L::uuid,'w'),(%2$L::uuid,'m'),(%3$L::uuid,'n'),(%4$L::uuid,'u'),(%5$L::uuid,'x'),(%6$L::uuid,'y'),(%7$L::uuid,'z'),(%8$L::uuid,'h'),(%9$L::uuid,'r'),(%10$L::uuid,'d'),(%11$L::uuid,'v'),(%12$L::uuid,'g'),(%13$L::uuid,'e'),(%14$L::uuid,'f')) x(id,n) where x.id in (select f from public.filter_roommate_candidates(array[%2$L::uuid,%3$L::uuid,%4$L::uuid,%5$L::uuid,%6$L::uuid,%7$L::uuid,%8$L::uuid,%9$L::uuid,%10$L::uuid,%12$L::uuid,%13$L::uuid], %15$L::uuid, null) f)$q$, uw, um, un, uu, ux, uy, uz, uh, ur, ud, uv, ug, ue, uf, gid)) || E'\n';
  out := out || pg_temp.t('I4 after draft 37 the app can still read the candidate opt-in columns it needs (profiles)', '1', uw, 'authenticated', 'q', format($q$select count(*)::text from public.profiles where user_id = %5$L and gender_filter_opt_in is true$q$, uw, um, un, uu, ux, uy, uz, uh, ur, ud, uv, ug, ue, uf, gid)) || E'\n';

  -- ===== DDL =====
drop function if exists public.filter_roommate_candidates(uuid[], uuid, text);
drop function if exists private.roommate_pair_gender_ok(boolean, text, text, boolean, text, text);
drop function if exists private.gender_pref_allows(text, text, text);
drop function if exists private.norm_gender_pref(text);
drop function if exists private.norm_self_gender(text);

  out := out || pg_temp.t('Z1 AFTER ROLLBACK the RPC is gone', 'ERR:missing', null, 'service_role', 'q', format($q$select count(*)::text from public.filter_roommate_candidates(array[%2$L::uuid])$q$, uw, um, un, uu, ux, uy, uz, uh, ur, ud, uv, ug, ue, uf, gid)) || E'\n';
  out := out || pg_temp.t('Z2 AFTER ROLLBACK the private helpers are gone', '0', null, 'service_role', 'q', format($q$select count(*)::text from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace where n.nspname='private' and p.proname in ('norm_self_gender','norm_gender_pref','gender_pref_allows','roommate_pair_gender_ok')$q$, uw, um, un, uu, ux, uy, uz, uh, ur, ud, uv, ug, ue, uf, gid)) || E'\n';

  raise exception 'RESULT%', E'\n' || out;
end
$outer$;
