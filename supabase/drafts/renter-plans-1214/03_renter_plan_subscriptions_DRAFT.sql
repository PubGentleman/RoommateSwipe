-- 03: renter plans tracked separately from host plans + monthly boost for opted-in hosts. DRAFT, NOT APPLIED.
-- Run after 01 and 02. Inert while public.app_config renter_paywall_enabled = false (nothing writes the new table until a
-- renter plan is sold, and checkout only sells them while the switch is ON).
--
-- Why (Errol): hosts who turn on a roommate profile need renter Plus or Elite for the roommate tools. Until now a renter plan
-- was stored on public.subscriptions, which holds ONE row per user (unique user_id) and is also where host / agent plans
-- (starter / pro / business) live, so a host on a paid host plan could not also hold Plus / Elite (checkout refused with 409),
-- and writing plus/elite there through apply_provider_subscription would have reset users.host_plan to 'none'.
--
-- After 03:
--   * public.renter_plan_subscriptions: one row per user for the RENTER plan only (plus / elite), written only by the
--     service-role RPC public.apply_renter_plan_subscription (Stripe webhook for plan_type = 'renter', RevenueCat webhook for
--     the plus / elite entitlements). public.subscriptions, users.host_plan / agent_plan / premium_until and every host-plan
--     gate are untouched by renter purchases.
--   * private.renter_tier() reads that table (and, for safety, any legacy plus/elite row on subscriptions; none exist today).
--   * private.grant_elite_monthly_boosts() includes Elite holders from the new table.
--   * public.apply_paid_profile_boost(): also accepts hosts with users.roommate_profile_visible = true (draft 191), read through
--     to_jsonb so it runs before that column exists. Everything else in the function is the live body, unchanged.
begin;

create table if not exists public.renter_plan_subscriptions (
  user_id uuid primary key references public.users(id) on delete cascade,
  plan text not null check (plan in ('plus', 'elite')),
  status text not null check (status in ('active', 'trialing', 'cancelling', 'past_due', 'cancelled')),
  provider text not null check (provider in ('stripe', 'revenuecat')),
  billing_cycle text not null default 'monthly' check (billing_cycle = 'monthly'),
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  stripe_customer_id text,
  stripe_subscription_id text,
  store_product_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists renter_plan_subscriptions_stripe_sub_idx on public.renter_plan_subscriptions (stripe_subscription_id) where stripe_subscription_id is not null;
alter table public.renter_plan_subscriptions enable row level security;
drop policy if exists renter_plan_subscriptions_own on public.renter_plan_subscriptions;
create policy renter_plan_subscriptions_own on public.renter_plan_subscriptions
  for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.renter_plan_subscriptions from anon, authenticated;
grant select on public.renter_plan_subscriptions to authenticated;

-- The only writer. Returns 'applied' | 'stripe_managed' | 'other_subscription_active'.
--  * an App Store (RevenueCat) event never overrides a live Stripe renter plan;
--  * an event for a different Stripe subscription than the live one is a stale duplicate and is ignored;
--  * 'cancelled' keeps the row (plan = last plan) so history and the provider stay known.
create or replace function public.apply_renter_plan_subscription(
  p_user_id uuid, p_plan text, p_status text, p_provider text,
  p_current_period_end timestamptz default null, p_cancel_at_period_end boolean default false,
  p_stripe_customer_id text default null, p_stripe_subscription_id text default null, p_store_product_id text default null)
returns text language plpgsql security definer set search_path = '' as $$
declare r public.renter_plan_subscriptions; v_live boolean;
begin
  if p_user_id is null then raise exception 'user required'; end if;
  if p_plan is null or p_plan not in ('plus', 'elite') then raise exception 'Unknown renter plan.'; end if;
  if p_status is null or p_status not in ('active', 'trialing', 'cancelling', 'past_due', 'cancelled') then raise exception 'Unknown status.'; end if;
  if p_provider is null or p_provider not in ('stripe', 'revenuecat') then raise exception 'Unknown provider.'; end if;
  if not exists (select 1 from public.users u where u.id = p_user_id) then raise exception 'User not found.'; end if;

  perform pg_advisory_xact_lock(hashtext('renterplan:' || p_user_id::text));
  select * into r from public.renter_plan_subscriptions where user_id = p_user_id for update;
  v_live := found and r.status in ('active', 'trialing', 'cancelling', 'past_due')
            and (r.current_period_end is null or r.current_period_end > now());
  if v_live and r.provider = 'stripe' and p_provider = 'revenuecat' then return 'stripe_managed'; end if;
  if v_live and r.provider = 'stripe' and p_provider = 'stripe' and r.stripe_subscription_id is not null
     and p_stripe_subscription_id is not null and r.stripe_subscription_id <> p_stripe_subscription_id then
    return 'other_subscription_active';
  end if;

  insert into public.renter_plan_subscriptions as t
    (user_id, plan, status, provider, current_period_end, cancel_at_period_end, stripe_customer_id, stripe_subscription_id, store_product_id)
  values (p_user_id, p_plan, p_status, p_provider, p_current_period_end, coalesce(p_cancel_at_period_end, false),
          p_stripe_customer_id, p_stripe_subscription_id, p_store_product_id)
  on conflict (user_id) do update set
    plan = excluded.plan, status = excluded.status, provider = excluded.provider,
    current_period_end = excluded.current_period_end, cancel_at_period_end = excluded.cancel_at_period_end,
    stripe_customer_id = coalesce(excluded.stripe_customer_id, t.stripe_customer_id),
    stripe_subscription_id = case when excluded.provider = 'stripe' then coalesce(excluded.stripe_subscription_id, t.stripe_subscription_id) else null end,
    store_product_id = case when excluded.provider = 'revenuecat' then coalesce(excluded.store_product_id, t.store_product_id) else null end,
    updated_at = now();
  return 'applied';
end $$;
revoke all on function public.apply_renter_plan_subscription(uuid, text, text, text, timestamptz, boolean, text, text, text) from public, anon, authenticated;
grant execute on function public.apply_renter_plan_subscription(uuid, text, text, text, timestamptz, boolean, text, text, text) to service_role;

-- Tier: renter plan row first, legacy subscriptions plus/elite as a fallback. past_due is NOT entitled (same as 01).
create or replace function private.renter_tier(p_uid uuid)
returns text language sql stable security definer set search_path = '' as $$
  select case
    when p_uid is null then 'exempt'
    when private.is_staff(p_uid) then 'exempt'
    when exists (select 1 from public.users u where u.id = p_uid) and not private.is_renter(p_uid) then 'exempt'
    else coalesce((
      select case when bool_or(x.plan = 'elite') then 'elite' else 'plus' end
        from (
          -- Draft 03: the renter plan's own row (separate from any host plan).
          select lower(r.plan) as plan from public.renter_plan_subscriptions r
           where r.user_id = p_uid
             and (r.status in ('active', 'trialing')
                  or (r.status = 'cancelling' and (r.current_period_end is null or r.current_period_end > now())))
          union all
          -- Legacy: a renter plan stored on subscriptions (before draft 03; none exist in production today).
          select case when lower(s.plan) in ('elite', 'renter_elite') then 'elite' else 'plus' end
            from public.subscriptions s
           where s.user_id = p_uid
             and lower(s.plan) in ('plus', 'elite', 'renter_plus', 'renter_elite')
             and (lower(coalesce(s.status, '')) in ('active', 'trialing')
                  or (lower(coalesce(s.status, '')) = 'cancelling' and (s.current_period_end is null or s.current_period_end > now())))
        ) x
       having count(*) > 0), 'free')
  end;
$$;

create or replace function private.grant_elite_monthly_boosts()
returns integer language plpgsql security definer set search_path = '' as $$
declare v_n integer;
begin
  if not private.renter_paywall_on() then return 0; end if;
  insert into public.renter_elite_boost_grants (user_id, period)
  select distinct c.user_id, private.ny_month_start()
    from (select r.user_id from public.renter_plan_subscriptions r where r.plan = 'elite'
          union
          select s.user_id from public.subscriptions s where lower(coalesce(s.plan, '')) in ('elite', 'renter_elite')) c
   where private.renter_tier(c.user_id) = 'elite'
  on conflict (user_id, period) do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

create or replace function public.apply_paid_profile_boost(p_user_id uuid, p_boost_type text, p_hours integer, p_started_at timestamp with time zone, p_price_cents integer, p_checkout_session_id text)
 returns text
 language plpgsql
 security definer
 set search_path to ''
as $function$
DECLARE
  v_role text; v_hours integer; v_boost_id uuid; v_until timestamptz; v_exp timestamptz; v_started timestamptz := coalesce(p_started_at, now());
  v_roommate_host boolean;
BEGIN
  IF p_checkout_session_id IS NULL OR p_checkout_session_id = '' THEN RAISE EXCEPTION 'checkout session id required' USING errcode = '22023'; END IF;
  v_hours := CASE p_boost_type WHEN 'quick' THEN 24 WHEN 'standard' THEN 72 WHEN 'extended' THEN 168 END;
  IF v_hours IS NULL OR v_hours IS DISTINCT FROM p_hours THEN RAISE EXCEPTION 'boost type and duration do not match' USING errcode = '22023'; END IF;

  PERFORM pg_advisory_xact_lock(hashtext('profileboost:' || p_checkout_session_id));
  IF EXISTS (SELECT 1 FROM public.profile_boost_purchases h WHERE h.stripe_checkout_session_id = p_checkout_session_id) THEN
    RETURN 'duplicate';
  END IF;

  -- Renter accounts only (same role rule as public.current_app_role()).
  -- Draft 03: plus hosts who opted into a roommate profile (draft 191's users.roommate_profile_visible, read through to_jsonb
  -- so this runs before that column exists; missing column = not opted in). Same rule as private.is_renter().
  SELECT CASE
           WHEN u.role IN ('admin', 'support') THEN 'admin'
           WHEN u.host_type = 'company' OR u.role = 'company' THEN 'company'
           WHEN u.host_type = 'agent' OR u.role = 'agent' THEN 'agent'
           WHEN u.role = 'host' THEN 'host'
           ELSE 'renter'
         END,
         (lower(coalesce(u.role, '')) = 'host' AND coalesce((to_jsonb(u) ->> 'roommate_profile_visible')::boolean, false))
    INTO v_role, v_roommate_host FROM public.users u WHERE u.id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'user not found' USING errcode = 'P0002'; END IF;
  IF v_role <> 'renter' AND NOT coalesce(v_roommate_host, false) THEN RAISE EXCEPTION 'profile boosts are for renter accounts' USING errcode = '42501'; END IF;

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
revoke all on function public.apply_paid_profile_boost(uuid, text, integer, timestamptz, integer, text) from public, anon, authenticated;
grant execute on function public.apply_paid_profile_boost(uuid, text, integer, timestamptz, integer, text) to service_role;

revoke all on function private.renter_tier(uuid), private.grant_elite_monthly_boosts() from public, anon, authenticated;

commit;
