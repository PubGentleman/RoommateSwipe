-- Local-only stub of the production tables/functions draft 194 touches (shapes read from lnjupgvvsbdooomvdjho, read-only).
do $$ begin if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; create role authenticated nologin; create role service_role nologin; end if; end $$;
create schema auth; create schema private;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claims', true)::json->>'sub','')::uuid $$;
grant usage on schema auth, public, private to anon, authenticated, service_role;
create table public.users (id uuid primary key, email text, role text, account_restricted boolean default false, is_deleted boolean default false);
create table public.groups (id uuid primary key default gen_random_uuid(), name text, type text default 'roommate', listing_id uuid,
  host_id uuid, created_by uuid, is_archived boolean default false, inquiry_status text, source_group_id uuid references public.groups(id) on delete set null,
  max_members integer default 4, created_at timestamptz default now());
create table public.group_members (id uuid primary key default gen_random_uuid(), group_id uuid references public.groups(id) on delete cascade,
  user_id uuid references public.users(id) on delete cascade, role text default 'member' check (role in ('admin','member')),
  status text default 'active' check (status in ('active','pending','left')), joined_at timestamptz default now(), is_host boolean default false,
  unique (group_id, user_id));
create table public.group_member_bans (group_id uuid, user_id uuid, banned_by uuid, banned_at timestamptz default now(), primary key (group_id, user_id));
create table public.interest_cards (id uuid primary key default gen_random_uuid(), sender_id uuid, recipient_id uuid, action text, listing_id uuid, created_at timestamptz default now());
create function private.block_banned_member() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.group_member_bans b where b.group_id = new.group_id and b.user_id = new.user_id) then
    raise exception 'You were removed from this group. An admin has to let you back in.' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger group_members_block_banned before insert on public.group_members for each row execute function private.block_banned_member();
create function private.group_members_not_deleted() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(new.status, 'active') = 'active' and (tg_op = 'INSERT' or old.status is distinct from new.status)
     and exists (select 1 from public.users u where u.id = new.user_id and coalesce(u.is_deleted, false)) then
    raise exception 'This account is scheduled for removal and cannot join groups.' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger group_members_not_deleted before insert or update of status on public.group_members for each row execute function private.group_members_not_deleted();
