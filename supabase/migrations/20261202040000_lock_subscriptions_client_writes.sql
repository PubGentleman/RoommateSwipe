-- Lock client writes to billing/plan tables.
-- Before: any signed-in user could INSERT/UPDATE their own public.subscriptions row (and host_subscriptions,
-- boost_purchases, credit_transactions rows) and so fake a paid plan / boost credits. Edge functions and
-- AI features read subscriptions.plan to gate paid features, and set_my_agent_plan trusted it.
-- After: clients can only SELECT their own rows. Writers are service_role (Stripe/RevenueCat webhooks, checkout
-- functions), the signup trigger (definer), apply_provider_subscription (service-role-only definer) and two
-- narrowly scoped client RPCs (cancel / reactivate a non-provider-managed subscription).

-- 1. subscriptions: owner SELECT only, and not the Stripe ids.
drop policy if exists "Users can insert own subscription" on public.subscriptions;
drop policy if exists "Users can update own subscription" on public.subscriptions;
revoke all on public.subscriptions from anon, authenticated;
grant select (id, user_id, plan, billing_cycle, status, current_period_end, cancel_at_period_end, created_at, updated_at)
  on public.subscriptions to authenticated;

-- 2. host_subscriptions (plan, boost_credits): owner SELECT only.
drop policy if exists "Users can update own subscription" on public.host_subscriptions;
revoke all on public.host_subscriptions from anon, authenticated;
grant select on public.host_subscriptions to authenticated;

-- 3. boost_purchases and credit_transactions: ledgers written by server code only (no client writer exists).
drop policy if exists "Users can insert own purchases" on public.boost_purchases;
drop policy if exists "boost_purchases_insert_own" on public.boost_purchases;
revoke all on public.boost_purchases from anon, authenticated;
grant select on public.boost_purchases to authenticated;

drop policy if exists "Users can create own credit transactions" on public.credit_transactions;
revoke all on public.credit_transactions from anon, authenticated;
grant select on public.credit_transactions to authenticated;

-- 4. top_up_purchases / stripe_processed_events: RLS already blocked writes; remove the grants too.
revoke all on public.top_up_purchases from anon, authenticated;
grant select on public.top_up_purchases to authenticated;
revoke all on public.stripe_processed_events from anon, authenticated;

-- 5. referral_rewards is read-only config.
revoke insert, update, delete, truncate, references, trigger, maintain on public.referral_rewards from anon, authenticated;

-- 6. referrals: clients may only create plain 'invited' rows (trackInvite/trackLinkShare). Status changes, referred_id,
--    reward fields and timestamps are written by claim_referral / advance_my_referral only.
drop policy if exists "Users can create referrals" on public.referrals;
create policy "Users can create invite rows" on public.referrals
  for insert to authenticated
  with check (
    referrer_id = (select auth.uid())
    and status = 'invited'
    and referred_id is null
    and coalesce(reward_amount, 0) = 0
    and coalesce(reward_claimed, false) = false
    and signed_up_at is null and onboarded_at is null and subscribed_at is null
  );
revoke insert on public.referrals from anon;
revoke update, delete, truncate, references, trigger, maintain on public.referrals from anon, authenticated;

-- 7. Other client-owned usage tables keep their (legitimate) client writes; just drop the unneeded dangerous privileges.
revoke truncate, references, trigger, maintain on public.usage_tracking, public.boosts, public.boost_history,
  public.auto_boost_schedules, public.pi_usage_log from anon, authenticated;

-- 8. Signup trigger: still creates the free subscription + usage rows (definer, runs as owner); pin search_path.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.subscriptions (user_id, plan, status) values (new.id, 'basic', 'active');
  insert into public.usage_tracking (user_id) values (new.id);
  return new;
end;
$$;

-- 9. The one server-side writer for plan state. Callable by service_role only (webhooks / admin tooling).
create or replace function public.apply_provider_subscription(
  p_user_id uuid,
  p_plan text,
  p_status text,
  p_billing_cycle text default null,
  p_current_period_end timestamptz default null,
  p_cancel_at_period_end boolean default false,
  p_stripe_customer_id text default null,
  p_stripe_subscription_id text default null
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text;
  v_host_type text;
  v_paid boolean;
begin
  if p_user_id is null then raise exception 'user required'; end if;
  if p_plan is null or p_plan not in ('basic', 'plus', 'elite', 'starter', 'pro', 'business') then
    raise exception 'Unknown plan.';
  end if;
  if p_status is null or p_status not in ('active', 'cancelled', 'cancelling', 'past_due', 'trialing') then
    raise exception 'Unknown status.';
  end if;
  if p_billing_cycle is not null and p_billing_cycle not in ('monthly', '3month', 'annual') then
    raise exception 'Unknown billing cycle.';
  end if;

  select role, host_type into v_role, v_host_type from public.users where id = p_user_id;
  if not found then raise exception 'User not found.'; end if;

  insert into public.subscriptions as s
    (user_id, plan, status, billing_cycle, current_period_end, cancel_at_period_end, stripe_customer_id, stripe_subscription_id)
  values
    (p_user_id, p_plan, p_status, p_billing_cycle, p_current_period_end, coalesce(p_cancel_at_period_end, false),
     p_stripe_customer_id, p_stripe_subscription_id)
  on conflict (user_id) do update set
    plan = excluded.plan,
    status = excluded.status,
    billing_cycle = excluded.billing_cycle,
    current_period_end = excluded.current_period_end,
    cancel_at_period_end = excluded.cancel_at_period_end,
    stripe_customer_id = coalesce(excluded.stripe_customer_id, s.stripe_customer_id),
    stripe_subscription_id = coalesce(excluded.stripe_subscription_id, s.stripe_subscription_id),
    updated_at = now();

  -- Keep the locked users.* plan fields in step with the subscription.
  v_paid := p_plan <> 'basic' and p_status in ('active', 'trialing', 'cancelling');
  update public.users u set
    premium_until = case when v_paid then coalesce(p_current_period_end, u.premium_until) else null end,
    agent_plan = case when v_host_type = 'agent'
                      then (case when v_paid and p_plan in ('starter', 'pro', 'business') then p_plan else 'pay_per_use' end)
                      else u.agent_plan end,
    host_plan = case when v_role = 'host'
                     then (case when v_paid and p_plan in ('starter', 'pro', 'business') then p_plan else 'none' end)
                     else u.host_plan end
  where u.id = p_user_id;
end;
$$;

revoke all on function public.apply_provider_subscription(uuid, text, text, text, timestamptz, boolean, text, text) from public, anon, authenticated;
grant execute on function public.apply_provider_subscription(uuid, text, text, text, timestamptz, boolean, text, text) to service_role;

-- 10. Client-initiated, non-paid actions on the caller's own subscription.
create or replace function public.cancel_my_subscription_at_period_end()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  s public.subscriptions;
begin
  if v_uid is null then raise exception 'Not authenticated' using errcode = '28000'; end if;
  select * into s from public.subscriptions where user_id = v_uid for update;
  if not found or s.plan = 'basic' then raise exception 'You have no paid subscription to cancel.'; end if;
  if s.stripe_subscription_id is not null then
    raise exception 'PROVIDER_MANAGED: cancel this subscription from Manage billing; the payment provider controls it.';
  end if;
  if s.status not in ('active', 'trialing') then raise exception 'This subscription is not active.'; end if;
  update public.subscriptions set status = 'cancelling', cancel_at_period_end = true where user_id = v_uid;
end;
$$;

create or replace function public.reactivate_my_subscription()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  s public.subscriptions;
begin
  if v_uid is null then raise exception 'Not authenticated' using errcode = '28000'; end if;
  select * into s from public.subscriptions where user_id = v_uid for update;
  if not found or s.plan = 'basic' then raise exception 'You have no paid subscription to reactivate.'; end if;
  if s.stripe_subscription_id is not null then
    raise exception 'PROVIDER_MANAGED: reactivate this subscription from Manage billing; the payment provider controls it.';
  end if;
  if s.status <> 'cancelling' then raise exception 'This subscription is not scheduled to cancel.'; end if;
  if s.current_period_end is not null and s.current_period_end < now() then
    raise exception 'This subscription has already ended.';
  end if;
  update public.subscriptions set status = 'active', cancel_at_period_end = false where user_id = v_uid;
end;
$$;

revoke all on function public.cancel_my_subscription_at_period_end() from public, anon;
revoke all on function public.reactivate_my_subscription() from public, anon;
grant execute on function public.cancel_my_subscription_at_period_end() to authenticated;
grant execute on function public.reactivate_my_subscription() to authenticated;
