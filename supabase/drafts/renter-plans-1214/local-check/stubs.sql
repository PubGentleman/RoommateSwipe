
create schema auth; create schema private;
do $r$ begin if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if; if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if; if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role; end if; end $r$;
grant usage on schema public, private to authenticated;
create table public.cur(uid uuid);
create function auth.uid() returns uuid language sql stable as $$ select uid from public.cur limit 1 $$;
create table public.users(id uuid primary key, role text, host_type text);
create table public.admin_users(user_id uuid);
create function private.is_staff(u uuid) returns boolean language sql stable as $$ select exists(select 1 from public.admin_users a where a.user_id=u) $$;
create table public.app_config(key text primary key, value boolean, updated_at timestamptz, updated_by uuid);
create table public.subscriptions(user_id uuid, plan text, status text, current_period_end timestamptz);
create table public.interest_cards(id serial primary key, sender_id uuid, recipient_id uuid, listing_id uuid, created_at timestamptz default now(), action text default 'like');
create table public.super_interests(id serial, sender_id uuid, recipient_id uuid);
create table public.matches(id uuid primary key, user_id_1 uuid, user_id_2 uuid, listing_id uuid, is_support_thread boolean, match_type text default 'mutual', status text default 'matched');
create table public.messages(id serial primary key, match_id uuid, sender_id uuid, content text, read boolean default false, read_at timestamptz, created_at timestamptz default now(), metadata jsonb);
create table public.groups(id uuid primary key, created_by uuid, host_id uuid, created_by_agent uuid, agent_assembled boolean, type text);
create table public.group_members(group_id uuid, user_id uuid, status text, is_host boolean);
create table public.group_messages(id serial, group_id uuid, sender_id uuid, content text, message_type text);
create table public.group_likes(group_id uuid, user_id uuid);
create table public.group_invites(group_id uuid, inviter_id uuid);
create table public.group_join_requests(requester_id uuid, agent_group_id uuid, pi_auto_group_id uuid);
create table public.boosts(id uuid primary key default gen_random_uuid(), user_id uuid, is_active boolean, expires_at timestamptz, duration_hours integer, created_at timestamptz default now());
create table public.profile_boost_purchases(id uuid primary key default gen_random_uuid(), user_id uuid, boost_id uuid, boost_type text, duration_hours integer, started_at timestamptz, expires_at timestamptz, price_paid_cents integer, stripe_checkout_session_id text, created_at timestamptz default now());
-- Same contract as the live apply_paid_profile_boost (idempotent by key, renter accounts only, extends a live boost).
create function public.apply_paid_profile_boost(p_user_id uuid, p_boost_type text, p_hours integer, p_started_at timestamptz, p_price_cents integer, p_checkout_session_id text)
returns text language plpgsql security definer set search_path = '' as $$
declare v_role text; v_boost_id uuid; v_until timestamptz; v_exp timestamptz; v_started timestamptz := coalesce(p_started_at, now());
begin
  if exists (select 1 from public.profile_boost_purchases h where h.stripe_checkout_session_id = p_checkout_session_id) then return 'duplicate'; end if;
  select case when u.role = 'host' then 'host' else 'renter' end into v_role from public.users u where u.id = p_user_id;
  if v_role <> 'renter' then raise exception 'profile boosts are for renter accounts' using errcode = '42501'; end if;
  select b.id, case when b.is_active and b.expires_at > v_started then b.expires_at end into v_boost_id, v_until
    from public.boosts b where b.user_id = p_user_id order by (b.is_active and b.expires_at > v_started) desc, b.expires_at desc limit 1;
  v_exp := coalesce(v_until, v_started) + make_interval(hours => p_hours);
  if v_boost_id is null then insert into public.boosts (user_id, is_active, expires_at, duration_hours) values (p_user_id, true, v_exp, p_hours) returning id into v_boost_id;
  else update public.boosts set is_active = true, expires_at = v_exp, duration_hours = p_hours where id = v_boost_id; end if;
  insert into public.profile_boost_purchases (user_id, boost_id, boost_type, duration_hours, started_at, expires_at, price_paid_cents, stripe_checkout_session_id)
  values (p_user_id, v_boost_id, p_boost_type, p_hours, v_started, v_exp, coalesce(p_price_cents, 0), p_checkout_session_id);
  return 'applied';
end $$;
-- Stand-in for the live undo_last_swipe (deletes the caller's newest card), so the Elite wrapper and rollback can be checked.
create function public.undo_last_swipe() returns public.interest_cards language plpgsql security definer set search_path = '' as $$
declare v_card public.interest_cards;
begin
  select * into v_card from public.interest_cards ic where ic.sender_id = auth.uid() order by ic.created_at desc, ic.id desc limit 1;
  if v_card.id is null then raise exception 'Nothing to undo.' using errcode = 'P0002'; end if;
  delete from public.interest_cards where id = v_card.id;
  return v_card;
end $$;
grant execute on function public.undo_last_swipe() to authenticated;
