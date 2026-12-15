
do $$ begin if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; create role authenticated nologin; create role service_role nologin; end if; end $$;
create schema auth; create schema private;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claims', true)::json->>'sub','')::uuid $$;
grant usage on schema auth, public, private to anon, authenticated, service_role;
create table public.users (id uuid primary key, role text, host_type text, host_plan text, agent_plan text);
create table public.listings (id uuid primary key default gen_random_uuid(), title text, host_id uuid, assigned_agent_id uuid, rent integer, bedrooms integer,
  city text, listing_type text, is_active boolean default true, is_paused boolean default false, is_rented boolean default false, rented_date date);
create table public.listing_views (id uuid primary key default gen_random_uuid(), listing_id uuid, viewer_id uuid, view_date date, last_viewed_at timestamptz, view_count integer, unique (listing_id, viewer_id));
create table public.saved_listings (user_id uuid, listing_id text, created_at timestamptz default now(), primary key (user_id, listing_id));
create table public.interest_cards (id uuid primary key default gen_random_uuid(), sender_id uuid, recipient_id uuid, action text, created_at timestamptz default now(), status text, responded_at timestamptz, listing_id uuid);
create table public.apartment_inquiries (id uuid primary key default gen_random_uuid(), listing_id uuid, renter_id uuid, host_id uuid, status text default 'sent', created_at timestamptz default now(), updated_at timestamptz default now(), replied_at timestamptz);
create table public.groups (id uuid primary key default gen_random_uuid(), name text, type text, listing_id uuid, created_by uuid, inquiry_status text, created_at timestamptz default now(), updated_at timestamptz default now());
create table public.group_messages (id uuid primary key default gen_random_uuid(), group_id uuid, sender_id uuid, content text, message_type text, created_at timestamptz default now());
grant select, insert, update, delete on all tables in schema public to authenticated;
