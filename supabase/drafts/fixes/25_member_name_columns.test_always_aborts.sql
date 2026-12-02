-- 25_member_name_columns.test_always_aborts.sql
-- ALWAYS-ABORTING TEST for draft 25 (member name columns). Runs inside ONE DO block: temporary fixtures (auth.users via the real sign-up trigger chain), applies the draft DDL(s) 21, 25 then the 25 rollback, tests as
-- SET LOCAL ROLE anon/authenticated/service_role with simulated JWT claims, applies the ROLLBACK and re-checks, then RAISEs EXCEPTION so EVERYTHING is rolled back
-- (nothing applied, nothing persisted). Results come back in the error text ('RESULT' + one PASS/FAIL line per check). Needs drafts 16-18 applied (they are).
-- Baseline-count check plan (run AFTER, read-only): all 161 tables equal fixes/applied/step5-baseline.json (or the latest step8 snapshot), plus catalog checks listed in step9 plan.

do $outer$
declare
  ua uuid := gen_random_uuid(); uc uuid := gen_random_uuid(); ug uuid := gen_random_uuid(); pg1 uuid; gid uuid; iid uuid;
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
    (ua,'zz25-a@example.invalid','{"full_name":"Ann Zzaquux","first_name":"Ann","last_name":"Zzaquux"}'),
    (uc,'zz25-c@example.invalid','{"full_name":"Cora Zzcee","first_name":"Cora","last_name":"Zzcee"}'),
    (ug,'zz25-g@example.invalid','{"full_name":"Gus Zzagent","first_name":"Gus","last_name":"Zzagent"}');
  update public.users set role='host', host_type='company', company_name='Zz Realty Group' where id = uc;
  insert into public.preformed_groups (invite_code) values ('ZZ25' || substr(replace(gen_random_uuid()::text,'-',''),1,8)) returning id into pg1;
  insert into public.groups (name, created_by) values ('zz25 group', ua) returning id into gid;
  insert into public.preformed_group_members (preformed_group_id, user_id, name) values (pg1, ua, 'Ann Zzaquux') returning id into iid;
  out := out || pg_temp.t('B0 BASELINE: a full name is stored for another member to read', 'Ann Zzaquux', null, 'service_role', 'q', format($q$select name from public.preformed_group_members where id = %L$q$, iid)) || E'\n';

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

create or replace function public.member_name_as_display_name()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
begin
  if tg_table_name = 'preformed_group_members' then
    if new.user_id is not null then
      new.name := coalesce((select u.display_name from public.users u where u.id = new.user_id), public.compute_display_name(null, null, new.name), 'Member');
    else
      new.name := coalesce(public.compute_display_name(null, null, new.name), 'Member');
    end if;
  elsif tg_table_name = 'agent_group_invites' then
    if new.agent_id is not null then
      new.agent_name := (select u.display_name from public.users u where u.id = new.agent_id);
    end if;
  end if;
  return new;
end;
$function$;
revoke all on function public.member_name_as_display_name() from public, anon, authenticated;

drop trigger if exists preformed_members_display_name on public.preformed_group_members;
create trigger preformed_members_display_name
  before insert or update of name, user_id on public.preformed_group_members
  for each row execute function public.member_name_as_display_name();

drop trigger if exists agent_invites_display_name on public.agent_group_invites;
create trigger agent_invites_display_name
  before insert or update of agent_name, agent_id on public.agent_group_invites
  for each row execute function public.member_name_as_display_name();

update public.preformed_group_members m
   set name = coalesce((select u.display_name from public.users u where u.id = m.user_id), public.compute_display_name(null, null, m.name), 'Member')
 where m.name is distinct from coalesce((select u.display_name from public.users u where u.id = m.user_id), public.compute_display_name(null, null, m.name), 'Member');
update public.agent_group_invites i
   set agent_name = u.display_name
  from public.users u
 where u.id = i.agent_id and i.agent_name is distinct from u.display_name;

  delete from public.preformed_group_members;
  insert into public.preformed_group_members (preformed_group_id, user_id, name) values (pg1, ua, 'Evil Fullname Zzaquux') returning id into iid;
  out := out || pg_temp.t('A1 a client-supplied name for a real user is replaced by their display name', 'Ann Z.', null, 'service_role', 'q', format($q$select name from public.preformed_group_members where id = %L$q$, iid)) || E'\n';
  update public.preformed_group_members set name = 'Hacker Zzname' where id = iid;
  out := out || pg_temp.t('A2 an UPDATE cannot put another name there', 'Ann Z.', null, 'service_role', 'q', format($q$select name from public.preformed_group_members where id = %L$q$, iid)) || E'\n';
  insert into public.preformed_group_members (preformed_group_id, user_id, name) values (pg1, null, 'Jane Marie Zzdoe') returning id into iid;
  out := out || pg_temp.t('A3 a typed name for a person without an account becomes First L.', 'Jane Z.', null, 'service_role', 'q', format($q$select name from public.preformed_group_members where id = %L$q$, iid)) || E'\n';
  insert into public.preformed_group_members (preformed_group_id, user_id, name) values (pg1, null, 'Jane Z.') returning id into iid;
  out := out || pg_temp.t('A4 an already shortened name stays the same', 'Jane Z.', null, 'service_role', 'q', format($q$select name from public.preformed_group_members where id = %L$q$, iid)) || E'\n';
  insert into public.preformed_group_members (preformed_group_id, user_id, name) values (pg1, uc, 'x') returning id into iid;
  out := out || pg_temp.t('A5 a company account shows the business name', 'Zz Realty Group', null, 'service_role', 'q', format($q$select name from public.preformed_group_members where id = %L$q$, iid)) || E'\n';
  insert into public.preformed_group_members (preformed_group_id, user_id, name) values (pg1, null, 'Madonna') returning id into iid;
  out := out || pg_temp.t('A6 a single word stays', 'Madonna', null, 'service_role', 'q', format($q$select name from public.preformed_group_members where id = %L$q$, iid)) || E'\n';
  insert into public.agent_group_invites (agent_id, renter_id, group_id, agent_name) values (ug, ua, gid, 'Gus Zzagent') returning id into iid;
  out := out || pg_temp.t('A7 agent_name for the invited renter is the agent display name, not the full name', 'Gus Z.', null, 'service_role', 'q', format($q$select agent_name from public.agent_group_invites where id = %L$q$, iid)) || E'\n';
  out := out || pg_temp.t('A8 no last name left in either table', '0', null, 'service_role', 'q', $q$select ((select count(*) from public.preformed_group_members where name ~* 'zz(aquux|doe|name)') + (select count(*) from public.agent_group_invites where agent_name ~* 'zzagent'))::text$q$) || E'\n';
  out := out || pg_temp.t('A9 the trigger function is not callable by clients', 'ERR:perm', ua, 'authenticated', 'q', $q$select public.member_name_as_display_name()::text$q$) || E'\n';
  -- ===== ROLLBACK =====
drop trigger if exists agent_invites_display_name on public.agent_group_invites;
drop trigger if exists preformed_members_display_name on public.preformed_group_members;
drop function if exists public.member_name_as_display_name();

  delete from public.preformed_group_members;
  insert into public.preformed_group_members (preformed_group_id, user_id, name) values (pg1, ua, 'Raw Name') returning id into iid;
  out := out || pg_temp.t('R1 after rollback the trigger is gone (raw name kept)', 'Raw Name', null, 'service_role', 'q', format($q$select name from public.preformed_group_members where id = %L$q$, iid)) || E'\n';

  raise exception 'RESULT%', E'\n' || out;
end
$outer$;
