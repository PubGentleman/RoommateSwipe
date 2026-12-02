-- DRAFT 13 - NOT APPLIED. Server-side role authorization (role-separation branch, Dec 2 2026).
-- Why: the app now hides host features from renters (and renter features from hosts) in the UI, but a UI check is not security.
-- Today `listings` accepts an INSERT from ANY signed-in user whose id equals host_id (002_rls_policies.sql "Hosts can create listings":
-- with check (auth.uid() = host_id)), so a renter account can create and edit listings by calling the API directly.
-- What this does (all additive; no existing policy is dropped, so the live policy names do not have to match):
--   1. public.current_app_role()  - 'admin' | 'agent' | 'company' | 'host' | 'renter' from public.users (role, host_type). The role
--      columns are client-locked (lib/lockedColumns.ts), so a user cannot grant themselves a role.
--   2. public.is_host_account()   - true for host/agent/company/admin.
--   3. public.require_renter()    - helper that SECURITY DEFINER RPCs can call to refuse non-renters (see the list at the bottom).
--   4. RESTRICTIVE policies on listings: INSERT/UPDATE/DELETE additionally require a host-side account. Restrictive policies are
--      AND-ed with whatever permissive policies exist, whatever they are called. service_role bypasses RLS (webhooks, Edge Functions).
-- Verify before applying: select polname, polcmd, polpermissive from pg_policy where polrelid = 'public.listings'::regclass;
--   and that users.role / users.host_type exist (hosted-columns.json) and that a renter who becomes a host gets users.role='host'
--   BEFORE the first listing insert (accountSetupService / setup RPC sets it server-side).
-- Test plan (inside a transaction that always aborts): as a renter user insert into listings -> expect RLS violation;
--   as a host -> ok; as admin -> ok; select on listings must be unchanged (policies below are not FOR SELECT).
-- Rollback: 13_role_authorization.rollback.sql

create or replace function public.current_app_role()
returns text
language sql stable security definer
set search_path = ''
as $$
  select case
    when u.role in ('admin', 'support') then 'admin'
    when u.host_type = 'company' or u.role = 'company' then 'company'
    when u.host_type = 'agent' or u.role = 'agent' then 'agent'
    when u.role = 'host' then 'host'
    else 'renter'
  end
  from public.users u where u.id = (select auth.uid());
$$;
revoke all on function public.current_app_role() from public, anon;
grant execute on function public.current_app_role() to authenticated;

create or replace function public.is_host_account()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce(public.current_app_role() in ('host', 'agent', 'company', 'admin'), false);
$$;
revoke all on function public.is_host_account() from public, anon;
grant execute on function public.is_host_account() to authenticated;

create or replace function public.require_renter()
returns void
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if public.current_app_role() not in ('renter', 'admin') then
    raise exception 'This action is only for renter accounts.' using errcode = '42501';
  end if;
end $$;
revoke all on function public.require_renter() from public, anon;
grant execute on function public.require_renter() to authenticated;

drop policy if exists listings_insert_host_role_only on public.listings;
drop policy if exists listings_update_host_role_only on public.listings;
drop policy if exists listings_delete_host_role_only on public.listings;
create policy listings_insert_host_role_only on public.listings as restrictive for insert to authenticated
  with check (public.is_host_account());
create policy listings_update_host_role_only on public.listings as restrictive for update to authenticated
  using (public.is_host_account()) with check (public.is_host_account());
create policy listings_delete_host_role_only on public.listings as restrictive for delete to authenticated
  using (public.is_host_account());

-- FOLLOW-UPS (not in this file; each needs its function body from the live database before editing):
--  * Renter-only RPCs: add `perform public.require_renter();` as the first statement of create_group, join_open_group,
--    join_group_by_code, respond_to_group_invite (a host or agent should not join renter groups).
--  * Host-only reads: interest cards / applications for a host are limited to rows addressed to the host already; confirm the
--    policy on interest_cards (receiver_id = auth.uid()) and add `and public.is_host_account()` as a restrictive policy.
--  * Edge Functions that serve host tools (pi-host-matchmaker, match-groups-to-listings, company-pair-group, agent-pair-group):
--    pi-host-matchmaker and company-pair-group already check ownership / host_type; match-groups-to-listings accepts any signed-in
--    user and runs with the service key (cost-abuse risk): add a host-side check there (not edited, no Edge Function deploys here).
