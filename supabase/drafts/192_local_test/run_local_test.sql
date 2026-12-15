-- LOCAL STUB TEST ONLY for draft 192. Never run against production. Minimal stand-in schema, applies draft 192, checks it, rolls back.
create schema if not exists auth;
create schema if not exists private;
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role; end if;
end $$;
create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
grant usage on schema auth, private, public to authenticated, anon, service_role;
grant execute on function auth.uid() to authenticated, anon, service_role;
create table public.users (id uuid primary key, role text not null, is_deleted boolean, account_restricted boolean, roommate_profile_visible boolean not null default false);
create table public.profiles (user_id uuid primary key references public.users(id), sleep_schedule text);
-- Live has column-level INSERT/UPDATE grants only (migration 20261202020000_lock_trust_billing_columns); a new column gets none.
grant select on public.users to authenticated;
grant select on public.profiles to authenticated;
grant update (is_deleted) on public.users to authenticated;
grant update (sleep_schedule) on public.profiles to authenticated;

\i ../192_livein_host_matching_PROPOSED_NOT_APPLIED.sql

insert into public.users (id, role, roommate_profile_visible) values
  ('00000000-0000-0000-0000-0000000000a1', 'host', true),
  ('00000000-0000-0000-0000-00000000000a', 'renter', false),
  ('00000000-0000-0000-0000-0000000000a2', 'host', false);
update public.users set account_restricted = true where id = '00000000-0000-0000-0000-0000000000a2';
insert into public.profiles (user_id) values ('00000000-0000-0000-0000-0000000000a1'), ('00000000-0000-0000-0000-00000000000a'), ('00000000-0000-0000-0000-0000000000a2');

do $$
declare v text; t timestamptz; ok boolean;
begin
  -- default NULL = not asked
  if (select host_renter_search from public.users where id = '00000000-0000-0000-0000-0000000000a1') is not null then raise exception 'FAIL default'; end if;
  perform set_config('test.uid', '00000000-0000-0000-0000-0000000000a1', true);
  v := public.set_my_host_renter_search('with_roommates');
  if v <> 'with_roommates' or not (select roommate_profile_visible from public.users where id = '00000000-0000-0000-0000-0000000000a1') then raise exception 'FAIL with_roommates keeps switch'; end if;
  v := public.set_my_host_renter_search('whole_apartment');
  if (select host_renter_search from public.users where id = '00000000-0000-0000-0000-0000000000a1') <> 'whole_apartment' then raise exception 'FAIL store'; end if;
  if (select roommate_profile_visible from public.users where id = '00000000-0000-0000-0000-0000000000a1') then raise exception 'FAIL whole turns switch off'; end if;
  ok := false; begin perform public.set_my_host_renter_search('bogus'); exception when others then ok := true; end;
  if not ok then raise exception 'FAIL invalid choice accepted'; end if;
  t := public.mark_my_host_about_you(true);
  if (select host_about_you_at from public.profiles where user_id = '00000000-0000-0000-0000-0000000000a1') is null then raise exception 'FAIL mark'; end if;
  t := public.mark_my_host_about_you(false);
  if (select host_about_you_at from public.profiles where user_id = '00000000-0000-0000-0000-0000000000a1') is not null then raise exception 'FAIL clear'; end if;
  -- renters are refused
  perform set_config('test.uid', '00000000-0000-0000-0000-00000000000a', true);
  ok := false; begin perform public.set_my_host_renter_search('whole_apartment'); exception when others then ok := true; end;
  if not ok then raise exception 'FAIL renter allowed'; end if;
  ok := false; begin perform public.mark_my_host_about_you(true); exception when others then ok := true; end;
  if not ok then raise exception 'FAIL renter mark allowed'; end if;
  -- paused host refused
  perform set_config('test.uid', '00000000-0000-0000-0000-0000000000a2', true);
  ok := false; begin perform public.set_my_host_renter_search('with_roommates'); exception when others then ok := true; end;
  if not ok then raise exception 'FAIL paused host allowed'; end if;
  -- signed out refused
  perform set_config('test.uid', '', true);
  ok := false; begin perform public.set_my_host_renter_search('with_roommates'); exception when others then ok := true; end;
  if not ok then raise exception 'FAIL anon allowed'; end if;
  raise notice 'draft 192 RPC checks passed';
end $$;

-- Clients cannot write the columns directly (column UPDATE revoked).
do $$
declare ok boolean := false;
begin
  if has_column_privilege('authenticated', 'public.users', 'host_renter_search', 'UPDATE') then raise exception 'FAIL users column writable'; end if;
  if has_column_privilege('authenticated', 'public.profiles', 'host_about_you_at', 'UPDATE') then raise exception 'FAIL profiles column writable'; end if;
  if has_function_privilege('anon', 'public.set_my_host_renter_search(text)', 'EXECUTE') then raise exception 'FAIL anon execute'; end if;
  raise notice 'draft 192 grant checks passed';
end $$;

-- constraint
do $$ declare ok boolean := false; begin
  begin update public.users set host_renter_search = 'nope' where id = '00000000-0000-0000-0000-00000000000a'; exception when check_violation then ok := true; end;
  if not ok then raise exception 'FAIL check constraint'; end if;
  raise notice 'draft 192 constraint check passed';
end $$;

\i ../192_livein_host_matching.rollback_PROPOSED_NOT_APPLIED.sql
do $$ begin
  if exists (select 1 from information_schema.columns where table_name = 'users' and column_name = 'host_renter_search') then raise exception 'FAIL rollback users'; end if;
  if exists (select 1 from information_schema.columns where table_name = 'profiles' and column_name = 'host_about_you_at') then raise exception 'FAIL rollback profiles'; end if;
  if exists (select 1 from pg_proc where proname in ('set_my_host_renter_search', 'mark_my_host_about_you')) then raise exception 'FAIL rollback functions'; end if;
  raise notice 'draft 192 rollback checks passed';
end $$;
-- Re-apply after rollback (idempotent apply).
\i ../192_livein_host_matching_PROPOSED_NOT_APPLIED.sql
do $$ begin raise notice 'draft 192 re-apply passed'; end $$;
