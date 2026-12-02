-- 19_groups_address_visibility.test_always_aborts.sql
-- Runs draft 19 INSIDE one DO block with temporary fixtures (auth.users via the real sign-up trigger chain, groups, members, an invite), tests as SET LOCAL ROLE
-- anon/authenticated/service_role with simulated JWT claims, then RAISEs EXCEPTION so EVERYTHING is rolled back (nothing applied, nothing persisted).
-- Results come back in the error text ('RESULT' + one PASS/FAIL line per check). Needs drafts 17 and 18 to be applied already (private.is_staff).
-- Baseline-count check plan (run AFTER the test, read-only): count(*) of all 161 public/auth/storage tables must equal fixes/applied/step5-baseline.json
-- (allow only real sign-ups that arrived meanwhile), plus 0 new policies named groups_address_visibility in pg_policies.

do $outer$
declare
  ua uuid := gen_random_uuid(); ub uuid := gen_random_uuid(); uc uuid := gen_random_uuid(); ud uuid := gen_random_uuid(); uh uuid := gen_random_uuid(); uad uuid := gen_random_uuid();
  g_addr uuid; g_plain uuid; g_priv uuid; g_host uuid;
  out text := ''; n_plain bigint;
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
    (ua,'zz19-a@example.invalid','{"first_name":"Ann","last_name":"Zza"}'), (ub,'zz19-b@example.invalid','{"first_name":"Bob","last_name":"Zzb"}'),
    (uc,'zz19-c@example.invalid','{"first_name":"Cy","last_name":"Zzc"}'), (ud,'zz19-d@example.invalid','{"first_name":"Dee","last_name":"Zzd"}'),
    (uh,'zz19-h@example.invalid','{"first_name":"Hal","last_name":"Zzh","role":"host"}'), (uad,'zz19-ad@example.invalid','{"first_name":"Ada","last_name":"Zzad"}');
  insert into public.admin_users (user_id) values (uad);
  -- g_addr: discoverable, has a street address, created by A, B is a member, D has a pending invite. g_plain: discoverable, no address. g_priv: not discoverable, address. g_host: address, host_id = H.
  insert into public.groups (name, created_by, is_discoverable, city, listing_address) values ('Zz addr', ua, true, 'NYC', '1 Zz Street') returning id into g_addr;
  insert into public.groups (name, created_by, is_discoverable, city) values ('Zz plain', ua, true, 'NYC') returning id into g_plain;
  insert into public.groups (name, created_by, is_discoverable, city, listing_address) values ('Zz private', ua, false, 'NYC', '2 Zz Street') returning id into g_priv;
  insert into public.groups (name, created_by, is_discoverable, city, listing_address, host_id) values ('Zz host', ua, false, 'NYC', '3 Zz Street', uh) returning id into g_host;
  insert into public.group_members (group_id, user_id, status) values (g_addr, ua, 'active'), (g_addr, ub, 'active');
  insert into public.group_invites (group_id, inviter_id, invitee_id, status) values (g_addr, ua, ud, 'pending');
  select count(*) into n_plain from public.groups where listing_address is null and is_discoverable;

  out := out || pg_temp.t('B0 BASELINE: an outsider sees the discoverable group WITH its address (the hole)', '1', uc, 'authenticated', 'q', format($q$select count(*)::text from public.groups where id = %L and listing_address = '1 Zz Street'$q$, g_addr)) || E'\n';

  -- ===== DDL under test: draft 19 =====
-- 19_groups_address_visibility.sql
-- STATUS: DRAFT v1. NOT APPLIED. Written Dec 2 2026 (ET). Needs review + explicit approval before apply. Applied name when approved: step8_19_groups_address_visibility.
-- WHY (Elon residual 2): public.groups.listing_address (street address copied from the listing by create_listing_inquiry_group, or typed by the creator) is
--   readable through the existing SELECT policy `groups_select_owner_member_open` by ANY signed-in user whenever the group has is_discoverable = true
--   (creators can flip that flag on their own group with the column UPDATE grant), and by anyone with a pending invite. Column grants are table-wide for
--   `authenticated`, so the address travels with every `select *` of a discoverable group.
-- WHAT THE CLIENT DOES WITH IT (checked Dec 2 2026): listing_address is read only for groups the viewer belongs to or hosts: messageService.getHostConversations
--   (host's own inquiry groups), messageService search embed `group:groups!group_id(...)` (groups of the caller's own messages), screens/renter/GroupsScreen +
--   screens/shared/MessagesScreen (my groups). No browse/discover screen reads it: the open-group browse list uses list_open_groups (draft 14), which does not return it.
--   So hiding address-bearing groups from OUTSIDERS needs no client change.
-- LIVE FACTS (read-only, Dec 2 2026): prod has 0 rows in public.groups today, so nothing is exposed right now; this closes the door before the first group is created.
--   is_discoverable defaults to false; listings.address itself is selectable by anon and authenticated for ACTIVE listings (policy listings_select_public_active),
--   so for an active listing the address on the group is not more secret than the listing. It matters (a) for free-text addresses a creator types into a
--   discoverable group and (b) once a listing is rented/paused/hidden (the listing row disappears, the group copy stays) and (c) for the product rule that the
--   address is shown after the host accepts (groups.address_revealed): see OPEN QUESTION below.
-- DESIGN (smallest possible): ONE restrictive SELECT policy, no column change, no function, no trigger, no client change.
--   A RESTRICTIVE policy is AND-ed with every existing permissive policy, so nothing existing is dropped or loosened. A group row that has a listing_address is
--   visible only to: its creator, its host (host_id), the assembling agent (created_by_agent), an ACTIVE member (public.is_group_member, already EXECUTE-granted
--   to authenticated), someone with a pending invite to it, or staff (private.is_staff, applied by draft 18). Groups without an address behave exactly as today
--   (discoverable groups stay browsable). service_role/postgres bypass RLS as before. Edge Functions that read groups with the service key are unaffected.
-- RISKS: (1) an address-bearing group that is discoverable disappears from `select * from groups` for outsiders (the intended effect). list_open_groups is a
--   SECURITY DEFINER RPC and still lists it by name/city (without the address); if that is not wanted, add `and g.listing_address is null` there (separate edit).
--   (2) per-row cost: the OR short-circuits on `listing_address is null` for ordinary groups; is_group_member is a single indexed lookup.
--   (3) group_members / group_messages of such a group stay governed by their own policies (members only for messages; draft 14 note for members).
-- OPEN QUESTION FOR ELON/PRODUCT: if the intended rule is "renter members do not see the street address until the host accepts" (address_revealed), this draft does
--   NOT do that: members, host and creator see it from creation. Doing it needs either a column revoke + an RPC that returns the address only when address_revealed,
--   or a view; both change the client (select * on groups is used widely). Note listings.address is public for active listings, so hiding it only on the group
--   would not hide it from someone who can find the listing. Decide the product rule first.
-- Does NOT change any data. Rollback: 19_groups_address_visibility.rollback.sql (drops the policy).

drop policy if exists groups_address_visibility on public.groups;
create policy groups_address_visibility on public.groups as restrictive for select to authenticated
  using (
    listing_address is null
    or created_by = (select auth.uid())
    or host_id = (select auth.uid())
    or created_by_agent = (select auth.uid())
    or public.is_group_member(id)
    or exists (select 1 from public.group_invites i
               where i.group_id = groups.id and i.invitee_id = (select auth.uid()) and i.status = 'pending')
    or (select private.is_staff((select auth.uid())))
  );

  out := out || pg_temp.t('A1 outsider no longer sees the discoverable group that has an address', '0', uc, 'authenticated', 'q', format($q$select count(*)::text from public.groups where id = %L$q$, g_addr)) || E'\n';
  out := out || pg_temp.t('A2 outsider still sees discoverable groups WITHOUT an address (browse unchanged)', n_plain::text, uc, 'authenticated', 'q', $q$select count(*)::text from public.groups where listing_address is null and is_discoverable$q$) || E'\n';
  out := out || pg_temp.t('A3 outsider cannot read any address (select listing_address of every visible group)', '0', uc, 'authenticated', 'q', $q$select count(listing_address)::text from public.groups$q$) || E'\n';
  out := out || pg_temp.t('A4 creator sees their group and its address', '1', ua, 'authenticated', 'q', format($q$select count(*)::text from public.groups where id = %L and listing_address = '1 Zz Street'$q$, g_addr)) || E'\n';
  out := out || pg_temp.t('A5 active member sees the group and its address', '1', ub, 'authenticated', 'q', format($q$select count(*)::text from public.groups where id = %L and listing_address = '1 Zz Street'$q$, g_addr)) || E'\n';
  out := out || pg_temp.t('A6 invitee with a pending invite still sees the group (invite accept keeps working)', '1', ud, 'authenticated', 'q', format($q$select count(*)::text from public.groups where id = %L$q$, g_addr)) || E'\n';
  out := out || pg_temp.t('A7 host (host_id) sees the inquiry group and its address', '1', uh, 'authenticated', 'q', format($q$select count(*)::text from public.groups where id = %L and listing_address = '3 Zz Street'$q$, g_host)) || E'\n';
  out := out || pg_temp.t('A8 staff still sees the discoverable address group (restrictive policy exempts staff)', '1', uad, 'authenticated', 'q', format($q$select count(*)::text from public.groups where id = %L$q$, g_addr)) || E'\n';
  out := out || pg_temp.t('A8b staff gets no NEW access: a non-discoverable group they are not in stays hidden (permissive policy unchanged)', '0', uad, 'authenticated', 'q', format($q$select count(*)::text from public.groups where id = %L$q$, g_priv)) || E'\n';
  out := out || pg_temp.t('A9 non-member outsider cannot see the private address group (as before)', '0', uc, 'authenticated', 'q', format($q$select count(*)::text from public.groups where id = %L$q$, g_priv)) || E'\n';
  out := out || pg_temp.t('A10 service_role (Edge Functions) still reads everything', '4', null, 'service_role', 'q', format($q$select count(*)::text from public.groups where id in (%L,%L,%L,%L)$q$, g_addr, g_plain, g_priv, g_host)) || E'\n';
  out := out || pg_temp.t('A11 anon still cannot read groups', '0', null, 'anon', 'q', $q$select count(*)::text from public.groups$q$) || E'\n';
  out := out || pg_temp.t('A12 creator can still update their own group (policy is select-only)', '1', ua, 'authenticated', 'd', format($q$update public.groups set description = 'x' where id = %L$q$, g_addr)) || E'\n';
  out := out || pg_temp.t('A13 a member of ANOTHER group still sees plain discoverable groups, not the address group', '0', uc, 'authenticated', 'q', format($q$select count(*)::text from public.groups where id in (%L,%L)$q$, g_addr, g_priv)) || E'\n';
  raise exception 'RESULT%', E'\n' || out;
end
$outer$;
