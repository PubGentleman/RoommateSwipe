-- Minimal local stand-in of the production tables the CTO-248 migration touches.
do $$ begin
  if not exists (select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role nologin bypassrls; end if;
end $$;
create schema extensions; create schema private; create schema net; create schema vault;
create extension pgcrypto with schema extensions;
create table vault.decrypted_secrets (id uuid default gen_random_uuid(), name text, decrypted_secret text);
create table net.calls (id bigserial primary key, url text, body jsonb, headers jsonb, timeout_milliseconds int);
create function net.http_post(url text, body jsonb default '{}'::jsonb, params jsonb default '{}'::jsonb, headers jsonb default '{"Content-Type": "application/json"}'::jsonb, timeout_milliseconds integer default 5000)
returns bigint language plpgsql as $$ declare i bigint; begin
  if current_setting('test.net_fail', true) = 'on' then raise exception 'pg_net down'; end if;
  insert into net.calls(url, body, headers, timeout_milliseconds) values (url, body, headers, timeout_milliseconds) returning id into i; return i; end $$;

create table public.users (id uuid primary key, first_name text, account_restricted boolean default false, deleted_at timestamptz, notification_preferences jsonb default '{}'::jsonb);
create table public.matches (id uuid primary key, user_id_1 uuid, user_id_2 uuid);
create table public.messages (id uuid primary key default gen_random_uuid(), match_id uuid not null, sender_id uuid not null, content text not null, message_type text default 'text', deleted_at timestamptz, created_at timestamptz default now());
create table public.groups (id uuid primary key, name text, listing_id uuid, host_id uuid, inquiry_status text, type text);
create table public.group_members (id uuid primary key default gen_random_uuid(), group_id uuid, user_id uuid, status text default 'active', muted boolean default false);
create table public.group_messages (id uuid primary key default gen_random_uuid(), group_id uuid not null, sender_id uuid not null, content text not null, message_type text default 'text', deleted_at timestamptz);
create table public.blocked_users (id uuid primary key default gen_random_uuid(), blocker_id uuid, blocked_id uuid);
create table public.push_tokens (id uuid primary key default gen_random_uuid(), user_id uuid unique, token text, platform text);
