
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
-- The LIVE apply_paid_profile_boost body (copied Dec 15 2026, read-only, from project lnjupgvvsbdooomvdjho): renter accounts only.
create function public.apply_paid_profile_boost(p_user_id uuid, p_boost_type text, p_hours integer, p_started_at timestamp with time zone, p_price_cents integer, p_checkout_session_id text)
 returns text
 language plpgsql
 security definer
 set search_path to ''
as $function$
DECLARE
  v_role text; v_hours integer; v_boost_id uuid; v_until timestamptz; v_exp timestamptz; v_started timestamptz := coalesce(p_started_at, now());
BEGIN
  IF p_checkout_session_id IS NULL OR p_checkout_session_id = '' THEN RAISE EXCEPTION 'checkout session id required' USING errcode = '22023'; END IF;
  v_hours := CASE p_boost_type WHEN 'quick' THEN 24 WHEN 'standard' THEN 72 WHEN 'extended' THEN 168 END;
  IF v_hours IS NULL OR v_hours IS DISTINCT FROM p_hours THEN RAISE EXCEPTION 'boost type and duration do not match' USING errcode = '22023'; END IF;

  PERFORM pg_advisory_xact_lock(hashtext('profileboost:' || p_checkout_session_id));
  IF EXISTS (SELECT 1 FROM public.profile_boost_purchases h WHERE h.stripe_checkout_session_id = p_checkout_session_id) THEN
    RETURN 'duplicate';
  END IF;

  -- Renter accounts only (same role rule as public.current_app_role()).
  SELECT CASE
           WHEN u.role IN ('admin', 'support') THEN 'admin'
           WHEN u.host_type = 'company' OR u.role = 'company' THEN 'company'
           WHEN u.host_type = 'agent' OR u.role = 'agent' THEN 'agent'
           WHEN u.role = 'host' THEN 'host'
           ELSE 'renter'
         END
    INTO v_role FROM public.users u WHERE u.id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'user not found' USING errcode = 'P0002'; END IF;
  IF v_role <> 'renter' THEN RAISE EXCEPTION 'profile boosts are for renter accounts' USING errcode = '42501'; END IF;

  -- Serialize per renter; extend the live boost instead of cutting it short. Keep one row per renter.
  PERFORM pg_advisory_xact_lock(hashtext('profileboost:user:' || p_user_id::text));
  SELECT b.id, CASE WHEN b.is_active AND b.expires_at > v_started THEN b.expires_at END
    INTO v_boost_id, v_until
    FROM public.boosts b WHERE b.user_id = p_user_id
   ORDER BY (b.is_active AND b.expires_at > v_started) DESC, b.expires_at DESC
   LIMIT 1 FOR UPDATE;
  v_exp := coalesce(v_until, v_started) + make_interval(hours => v_hours);

  IF v_boost_id IS NULL THEN
    INSERT INTO public.boosts (user_id, is_active, expires_at, duration_hours)
    VALUES (p_user_id, true, v_exp, v_hours) RETURNING id INTO v_boost_id;
  ELSE
    UPDATE public.boosts SET is_active = true, expires_at = v_exp, duration_hours = v_hours WHERE id = v_boost_id;
    UPDATE public.boosts SET is_active = false WHERE user_id = p_user_id AND id <> v_boost_id AND is_active;
  END IF;

  INSERT INTO public.profile_boost_purchases (user_id, boost_id, boost_type, duration_hours, started_at, expires_at, price_paid_cents, stripe_checkout_session_id)
  VALUES (p_user_id, v_boost_id, p_boost_type, v_hours, v_started, v_exp, coalesce(p_price_cents, 0), p_checkout_session_id);
  RETURN 'applied';
END $function$;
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
