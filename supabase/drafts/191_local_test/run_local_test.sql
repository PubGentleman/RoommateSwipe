-- LOCAL STUB TEST ONLY for draft 191. Never run against production. Builds a minimal stand-in schema, applies draft 191 and checks it.
-- Run: psql -v ON_ERROR_STOP=1 -f this_file   (on an empty local Postgres; see the PR notes)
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
create table public.users (id uuid primary key, role text not null, gender text, is_deleted boolean, account_restricted boolean, last_active_at timestamptz default now());
create table public.profiles (user_id uuid primary key references public.users(id), gender_filter_opt_in boolean, household_gender_preference text, pet_allergy boolean, has_service_animal boolean);
create table public.group_members (group_id uuid, user_id uuid, status text);
grant select (id, role) on public.users to authenticated;
create or replace function private.is_restricted(uid uuid) returns boolean language sql stable as $$ select coalesce((select account_restricted from public.users where id = uid), false) $$;
\i genderfns.sql

\i ../191_host_roommate_profile_PROPOSED_NOT_APPLIED.sql

insert into public.users (id, role) values
  ('00000000-0000-0000-0000-00000000000a', 'renter'),
  ('00000000-0000-0000-0000-00000000000b', 'renter'),
  ('00000000-0000-0000-0000-0000000000a1', 'host'),
  ('00000000-0000-0000-0000-0000000000a2', 'host'),
  ('00000000-0000-0000-0000-0000000000c1', 'agent');
insert into public.profiles (user_id, pet_allergy) values
  ('00000000-0000-0000-0000-00000000000a', true), ('00000000-0000-0000-0000-00000000000b', true),
  ('00000000-0000-0000-0000-0000000000a1', true), ('00000000-0000-0000-0000-0000000000a2', true),
  ('00000000-0000-0000-0000-0000000000c1', true);

create or replace function pg_temp.ids_for(viewer uuid) returns text language plpgsql as $$
declare r text;
begin
  perform set_config('test.uid', viewer::text, true);
  select string_agg(right(x::text, 2), ',' order by x) into r from public.filter_roommate_candidates(array[
    '00000000-0000-0000-0000-00000000000a','00000000-0000-0000-0000-00000000000b','00000000-0000-0000-0000-0000000000a1',
    '00000000-0000-0000-0000-0000000000a2','00000000-0000-0000-0000-0000000000c1']::uuid[]) x;
  return coalesce(r, '');
end $$;

do $$
declare v text; ok boolean;
begin
  -- 1. Default OFF: hosts are not candidates.
  if exists (select 1 from public.users where roommate_profile_visible) then raise exception 'FAIL default not false'; end if;
  v := pg_temp.ids_for('00000000-0000-0000-0000-00000000000a');
  if v <> '0b' then raise exception 'FAIL 1 got %', v; end if;

  -- 2. Host a1 turns it on through the RPC (as themselves).
  perform set_config('test.uid', '00000000-0000-0000-0000-0000000000a1', true);
  if public.set_my_roommate_profile_visible(true) is not true then raise exception 'FAIL 2 rpc'; end if;
  v := pg_temp.ids_for('00000000-0000-0000-0000-00000000000a');
  if v <> '0b,a1' then raise exception 'FAIL 2 got %', v; end if;

  -- 3. Opted-in host as the viewer sees renters (not themselves, not the other host, not the agent).
  v := pg_temp.ids_for('00000000-0000-0000-0000-0000000000a1');
  if v <> '0a,0b' then raise exception 'FAIL 3 got %', v; end if;

  -- 4. Pet flags: opted-in host viewer gets renters' flags; renter viewer gets the opted-in host's flags; agent never.
  perform set_config('test.uid', '00000000-0000-0000-0000-0000000000a1', true);
  if (select count(*) from public.roommate_pet_flags(array['00000000-0000-0000-0000-00000000000a','00000000-0000-0000-0000-0000000000c1']::uuid[])) <> 1 then raise exception 'FAIL 4a'; end if;
  perform set_config('test.uid', '00000000-0000-0000-0000-00000000000a', true);
  if (select count(*) from public.roommate_pet_flags(array['00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-0000000000a2']::uuid[])) <> 1 then raise exception 'FAIL 4b'; end if;

  -- 5. A renter cannot turn it on; an agent cannot either. Turning OFF is always allowed.
  perform set_config('test.uid', '00000000-0000-0000-0000-00000000000a', true);
  begin perform public.set_my_roommate_profile_visible(true); raise exception 'FAIL 5 renter allowed'; exception when insufficient_privilege then null; end;
  perform set_config('test.uid', '00000000-0000-0000-0000-0000000000c1', true);
  begin perform public.set_my_roommate_profile_visible(true); raise exception 'FAIL 5 agent allowed'; exception when insufficient_privilege then null; end;
  if public.set_my_roommate_profile_visible(false) is not false then raise exception 'FAIL 5 off'; end if;

  -- 6. A paused host cannot turn it on.
  update public.users set account_restricted = true where id = '00000000-0000-0000-0000-0000000000a2';
  perform set_config('test.uid', '00000000-0000-0000-0000-0000000000a2', true);
  begin perform public.set_my_roommate_profile_visible(true); raise exception 'FAIL 6'; exception when insufficient_privilege then null; end;

  -- 7. Turning it off removes the host at once.
  perform set_config('test.uid', '00000000-0000-0000-0000-0000000000a1', true);
  perform public.set_my_roommate_profile_visible(false);
  v := pg_temp.ids_for('00000000-0000-0000-0000-00000000000b');
  if v <> '0a' then raise exception 'FAIL 7 got %', v; end if;

  -- 8. Privileges: authenticated can read the column, cannot update it, anon cannot call the setter.
  if not has_column_privilege('authenticated', 'public.users', 'roommate_profile_visible', 'SELECT') then raise exception 'FAIL 8 select'; end if;
  if has_column_privilege('authenticated', 'public.users', 'roommate_profile_visible', 'UPDATE') then raise exception 'FAIL 8 update'; end if;
  if has_function_privilege('anon', 'public.set_my_roommate_profile_visible(boolean)', 'EXECUTE') then raise exception 'FAIL 8 anon'; end if;
  if not has_function_privilege('authenticated', 'public.set_my_roommate_profile_visible(boolean)', 'EXECUTE') then raise exception 'FAIL 8 auth'; end if;
  raise notice 'DRAFT 191 LOCAL TESTS: ALL PASSED';
end $$;

\i ../191_host_roommate_profile.rollback_PROPOSED_NOT_APPLIED.sql
do $$ begin
  if exists (select 1 from information_schema.columns where table_name = 'users' and column_name = 'roommate_profile_visible') then raise exception 'FAIL rollback column'; end if;
  if pg_get_functiondef('public.filter_roommate_candidates(uuid[],uuid,text)'::regprocedure) not like '%u.role = ''renter''%' then raise exception 'FAIL rollback frc'; end if;
  raise notice 'DRAFT 191 ROLLBACK: OK';
end $$;
