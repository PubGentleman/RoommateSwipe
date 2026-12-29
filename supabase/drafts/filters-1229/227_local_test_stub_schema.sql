-- Local-only stub of the prod listings/users shape needed by draft 227. Never run against prod.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
end $$;
create schema if not exists private;
create table if not exists public.users (id uuid primary key, host_type text, account_restricted boolean default false);
create table if not exists public.admin_users (user_id uuid primary key);
create or replace function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
create or replace function private.visible_unless_restricted(p_uid uuid)
returns boolean language sql stable security definer set search_path to '' as $function$
  select coalesce(
         p_uid is null
      or not coalesce((select u.account_restricted from public.users u where u.id = p_uid), false)
      or p_uid = (select auth.uid())
      or exists (select 1 from public.admin_users a where a.user_id = (select auth.uid())),
         false);
$function$;
create table if not exists public.neighborhood_data (neighborhood text, borough text);
create table if not exists public.listings (
  id uuid primary key default gen_random_uuid(),
  title text, description text, address text, average_rating numeric, rent int, price int, bedrooms int, bathrooms int,
  city text, state text, neighborhood text, room_type text, listing_type text,
  amenities text[], available_date date, property_type text, pet_policy text, parking_type text,
  transit_info jsonb, host_id uuid, lease_term text, lease_terms_offered text[], preferred_tenant_gender text default 'any',
  is_active bool default true, is_rented bool default false, is_paused bool default false,
  auto_hidden bool default false, is_archived bool default false, archived_at timestamptz,
  home_pet_kinds text[], rooms_from_rent int, open_rooms_count int, rooms_next_available date,
  created_at timestamptz default now()
);
