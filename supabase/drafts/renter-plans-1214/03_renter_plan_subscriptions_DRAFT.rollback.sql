-- Rollback for 03_renter_plan_subscriptions_DRAFT.sql (DRAFT, not applied). Run before 02's and 01's rollbacks.
-- Restores 01's renter_tier, 02's monthly grant and the LIVE apply_paid_profile_boost (renter accounts only), then drops the table.
-- WARNING: renter plans sold after 03 live only in renter_plan_subscriptions. Export it first:
--   copy (select * from public.renter_plan_subscriptions) to stdout with csv header;
-- and keep the switch OFF (or migrate those rows) before running this.
begin;

create or replace function private.renter_tier(p_uid uuid)
returns text language sql stable security definer set search_path = '' as $$
  select case
    when p_uid is null then 'exempt'
    when private.is_staff(p_uid) then 'exempt'
    when exists (select 1 from public.users u where u.id = p_uid) and not private.is_renter(p_uid) then 'exempt'
    else coalesce((
      select case when lower(s.plan) in ('elite', 'renter_elite') then 'elite' else 'plus' end
        from public.subscriptions s
       where s.user_id = p_uid
         and lower(s.plan) in ('plus', 'elite', 'renter_plus', 'renter_elite')
         and (lower(coalesce(s.status, '')) in ('active', 'trialing')
              or (lower(coalesce(s.status, '')) = 'cancelling' and (s.current_period_end is null or s.current_period_end > now())))
       limit 1), 'free')
  end;
$$;

create or replace function private.grant_elite_monthly_boosts()
returns integer language plpgsql security definer set search_path = '' as $$
declare v_n integer;
begin
  if not private.renter_paywall_on() then return 0; end if;
  insert into public.renter_elite_boost_grants (user_id, period)
  select s.user_id, private.ny_month_start()
    from public.subscriptions s
   where lower(coalesce(s.plan, '')) in ('elite', 'renter_elite') and private.renter_tier(s.user_id) = 'elite'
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
revoke all on function public.apply_paid_profile_boost(uuid, text, integer, timestamptz, integer, text) from public, anon, authenticated;
grant execute on function public.apply_paid_profile_boost(uuid, text, integer, timestamptz, integer, text) to service_role;

drop function if exists public.apply_renter_plan_subscription(uuid, text, text, text, timestamptz, boolean, text, text, text);
drop table if exists public.renter_plan_subscriptions;

revoke all on function private.renter_tier(uuid), private.grant_elite_monthly_boosts() from public, anon, authenticated;
commit;
