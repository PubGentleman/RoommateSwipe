-- Lock self-editable trust / billing / plan / role columns on public.users and profiles.host_tier.
-- Before: anon + authenticated held TABLE-level INSERT/UPDATE/DELETE/TRUNCATE/REFERENCES/TRIGGER/MAINTAIN on
-- users and profiles, and the "own record" RLS policies have no column checks, so any signed-in user could
-- PATCH role='admin', identity_verified, premium_until, referral_credits, agent_plan, ... on their own row.
-- After: authenticated gets column-level INSERT/UPDATE on every column EXCEPT the locked list; anon gets none;
-- TRUNCATE/REFERENCES/TRIGGER/MAINTAIN are gone. Legitimate writers: service role (webhooks, edge functions)
-- or the SECURITY DEFINER functions below (all scoped to auth.uid() or to admins, search_path = '').
-- Rollback: /home/box/shared/roommateswipe/pre-lock-fields-backup/rollback.sql

-- 1. Signup trigger: do not trust a client-supplied role in auth metadata (it could say 'admin').
create or replace function public.handle_auth_user_created() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.users (id, email, full_name, role, onboarding_step, city, state, neighborhood)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'full_name', ''),
    case when new.raw_user_meta_data->>'role' in ('renter', 'host')
         then new.raw_user_meta_data->>'role' else 'renter' end,
    'profile',
    coalesce(new.raw_user_meta_data->>'city', 'New York'),
    coalesce(new.raw_user_meta_data->>'state', 'NY'),
    coalesce(new.raw_user_meta_data->>'neighborhood', 'Williamsburg')
  );
  return new;
end;
$$;

-- 2. Column-level grants ----------------------------------------------------------------------------------
revoke insert, update, truncate, references, trigger, maintain on public.users from anon, authenticated;
revoke insert, update, truncate, references, trigger, maintain on public.profiles from anon, authenticated;
revoke delete on public.users from anon;
revoke delete on public.profiles from anon;

do $$
declare
  v_users_locked text[] := array[
    'role', 'status', 'account_restricted', 'restricted_reason', 'is_deleted', 'deleted_at', 'parent_company_id',
    'host_type', 'host_type_locked_at', 'host_type_change_requested',
    'identity_verified', 'identity_verified_at', 'selfie_verified', 'selfie_verified_at', 'adult_verified',
    'license_verified', 'license_verified_at', 'license_verification_status', 'background_check_status',
    'verification', 'host_badge', 'host_is_verified_agent', 'host_agent_verification_paid',
    'host_plan', 'agent_plan', 'host_listings_included', 'host_free_boosts_remaining', 'premium_until',
    'referral_credits', 'referral_code',
    'free_message_unlock_used', 'free_message_unlock_conversation_id', 'free_message_unlock_used_at',
    'host_avg_rating', 'host_review_count', 'renter_avg_rating', 'renter_review_count', 'response_rate'
  ];
  v_profiles_locked text[] := array['host_tier'];
  v_cols text;
begin
  select string_agg(quote_ident(column_name), ', ' order by ordinal_position) into v_cols
    from information_schema.columns
   where table_schema = 'public' and table_name = 'users' and column_name <> all (v_users_locked);
  execute format('grant insert (%1$s), update (%1$s) on public.users to authenticated', v_cols);

  select string_agg(quote_ident(column_name), ', ' order by ordinal_position) into v_cols
    from information_schema.columns
   where table_schema = 'public' and table_name = 'profiles' and column_name <> all (v_profiles_locked);
  execute format('grant insert (%1$s), update (%1$s) on public.profiles to authenticated', v_cols);
end $$;

-- 3. Server paths for the legitimate client actions that used to write locked columns ---------------------

-- 3a. Onboarding / host-type choice. Role may only move between renter and host (admin is never reachable),
--     host_type is editable only inside the 24h grace window once locked, agent/company need a business email.
create or replace function public.set_my_host_setup(
  p_role text default null,
  p_host_type text default null,
  p_lock boolean default false,
  p_change_requested boolean default null,
  p_license_status text default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  u public.users;
  v_email text;
  v_domain text;
  v_in_grace boolean;
  v_type_changes boolean;
begin
  if v_uid is null then raise exception 'Not authenticated' using errcode = '28000'; end if;
  select * into u from public.users x where x.id = v_uid for update;
  if u.id is null then raise exception 'Finish setting up your account first.'; end if;
  if coalesce(u.is_deleted, false) then raise exception 'This account is scheduled for removal.'; end if;
  if u.role is null or u.role not in ('renter', 'host', 'agent', 'company') then
    raise exception 'This account type cannot be changed here.';
  end if;
  if p_role is not null and p_role <> u.role and p_role not in ('renter', 'host') then
    raise exception 'Invalid account type.';
  end if;
  if p_host_type is not null and p_host_type not in ('individual', 'company', 'agent') then
    raise exception 'Invalid host type.';
  end if;
  if p_license_status is not null and p_license_status not in ('pending', 'manual_review') then
    raise exception 'Invalid license status.';
  end if;

  v_in_grace := u.host_type_locked_at is null or u.host_type_locked_at > now() - interval '24 hours';
  v_type_changes := p_host_type is not null and p_host_type is distinct from u.host_type;
  if v_type_changes then
    if u.host_type is not null and not v_in_grace then
      raise exception 'Your host type is locked. Contact support to change it.';
    end if;
    if p_host_type in ('agent', 'company') then
      select au.email into v_email from auth.users au where au.id = v_uid;
      v_email := lower(btrim(coalesce(v_email, '')));
      v_domain := split_part(v_email, '@', 2);
      if not exists (select 1 from public.whitelisted_emails w where lower(btrim(w.email)) = v_email)
         and exists (select 1 from public.blocked_email_domains b where b.domain = v_domain) then
        raise exception 'Agent and company accounts require a business email address.';
      end if;
    end if;
  end if;

  update public.users set
    role = coalesce(p_role, role),
    host_type = coalesce(p_host_type, host_type),
    host_type_locked_at = case
      when p_lock and (host_type_locked_at is null or v_in_grace or v_type_changes) then now()
      else host_type_locked_at end,
    host_type_change_requested = coalesce(p_change_requested, host_type_change_requested),
    license_verification_status = case
      when p_license_status is not null and coalesce(license_verification_status, '') <> 'verified' then p_license_status
      else license_verification_status end
  where id = v_uid;
end $$;

-- 3b. Agent plan: free tier any time; a paid tier only with a matching active subscriptions row.
create or replace function public.set_my_agent_plan(p_plan text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'Not authenticated' using errcode = '28000'; end if;
  if p_plan not in ('pay_per_use', 'starter', 'pro', 'business') then raise exception 'Unknown plan.'; end if;
  if p_plan <> 'pay_per_use' and not exists (
    select 1 from public.subscriptions s where s.user_id = v_uid and s.plan = p_plan and s.status = 'active'
  ) then
    raise exception 'No active subscription for that plan.';
  end if;
  update public.users set agent_plan = p_plan where id = v_uid;
end $$;

-- 3c. Ratings are derived from the review tables, never client-supplied.
create or replace function public.recompute_user_ratings(p_user_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare n integer; a numeric;
begin
  if (select auth.uid()) is null then raise exception 'Not authenticated' using errcode = '28000'; end if;
  select count(*), avg(r.rating) into n, a from public.host_reviews r where r.host_id = p_user_id and r.status = 'published';
  if n > 0 then
    update public.users set host_avg_rating = round(a, 1), host_review_count = n where id = p_user_id;
  end if;
  select count(*), avg(r.rating) into n, a from public.renter_reviews r where r.renter_id = p_user_id and r.status = 'published';
  if n > 0 then
    update public.users set renter_avg_rating = round(a, 1), renter_review_count = n where id = p_user_id;
  end if;
end $$;

-- 3d. Admin tools (no admin accounts exist yet; role = 'admin' can only be set with the service role).
create or replace function public.is_platform_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.users u where u.id = (select auth.uid()) and u.role = 'admin')
$$;

create or replace function public.admin_set_user_status(p_user_id uuid, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_platform_admin() then raise exception 'Admins only.' using errcode = '42501'; end if;
  if p_status not in ('active', 'suspended', 'banned') then raise exception 'Unknown status.'; end if;
  update public.users set status = p_status where id = p_user_id;
end $$;

create or replace function public.admin_set_user_premium(p_user_id uuid, p_until timestamptz) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_platform_admin() then raise exception 'Admins only.' using errcode = '42501'; end if;
  update public.users set premium_until = p_until where id = p_user_id;
end $$;

create or replace function public.admin_restrict_user(p_user_id uuid, p_restricted boolean, p_reason text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_platform_admin() then raise exception 'Admins only.' using errcode = '42501'; end if;
  update public.users set account_restricted = p_restricted,
         restricted_reason = case when p_restricted then left(coalesce(p_reason, 'moderation_action'), 100) else null end
   where id = p_user_id;
end $$;

-- 3e. Referral credits: all awards and spends happen here.
create or replace function public._grant_referral_credits(p_user_id uuid, p_amount integer, p_desc text, p_referral_id uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.credit_transactions (user_id, amount, type, description, referral_id)
  values (p_user_id, p_amount, 'referral_reward', p_desc, p_referral_id);
  update public.users set referral_credits = coalesce(referral_credits, 0) + p_amount where id = p_user_id;
end $$;

create or replace function public._award_referral_milestone(p_user_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare n integer; v_milestone text; r public.referral_rewards;
begin
  select count(*) into n from public.referrals where referrer_id = p_user_id and status in ('signed_up', 'onboarded', 'subscribed');
  v_milestone := case n when 5 then '5_referrals' when 10 then '10_referrals' when 25 then '25_referrals' when 50 then '50_referrals' end;
  if v_milestone is null then return; end if;
  if exists (select 1 from public.credit_transactions t where t.user_id = p_user_id and t.description = 'Milestone: ' || v_milestone) then return; end if;
  select * into r from public.referral_rewards x where x.milestone = v_milestone and x.active limit 1;
  if r.id is not null and r.reward_type = 'credits' and coalesce(r.reward_value, 0) > 0 then
    perform public._grant_referral_credits(p_user_id, r.reward_value::integer, 'Milestone: ' || v_milestone);
  end if;
end $$;

create or replace function public.claim_referral(p_code text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  me public.users;
  v_ref uuid;
  v_rid uuid;
begin
  if v_uid is null then raise exception 'Not authenticated' using errcode = '28000'; end if;
  select * into me from public.users where id = v_uid;
  if me.id is null then return false; end if;
  if me.created_at < now() - interval '14 days' then return false; end if;
  if exists (select 1 from public.referrals r where r.referred_id = v_uid and r.status in ('signed_up', 'onboarded', 'subscribed')) then return false; end if;
  select u.id into v_ref from public.users u where upper(u.referral_code) = upper(btrim(coalesce(p_code, ''))) limit 1;
  if v_ref is null or v_ref = v_uid then return false; end if;

  select r.id into v_rid from public.referrals r
   where r.referrer_id = v_ref and r.referred_id is null and lower(r.referred_email) = lower(coalesce(me.email, '')) limit 1;
  if v_rid is not null then
    update public.referrals set referred_id = v_uid, status = 'signed_up', signed_up_at = now(), reward_amount = 2 where id = v_rid;
  else
    insert into public.referrals (referrer_id, referred_id, invite_method, status, signed_up_at, reward_amount)
    values (v_ref, v_uid, 'link', 'signed_up', now(), 2) returning id into v_rid;
  end if;
  perform public._grant_referral_credits(v_ref, 2, 'Friend signed up', v_rid);
  perform public._award_referral_milestone(v_ref);
  update public.users set referred_by_code = upper(btrim(p_code)) where id = v_uid;
  return true;
end $$;

create or replace function public.advance_my_referral(p_stage text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  me public.users;
  rf public.referrals;
  v_desc text;
  v_amount integer;
  v_cur integer;
  v_new integer;
begin
  if v_uid is null then raise exception 'Not authenticated' using errcode = '28000'; end if;
  if p_stage not in ('onboarded', 'subscribed') then raise exception 'Unknown stage.'; end if;
  select * into me from public.users where id = v_uid;
  select * into rf from public.referrals r where r.referred_id = v_uid order by r.created_at limit 1;
  if rf.id is null then return false; end if;
  if p_stage = 'onboarded' and not (coalesce(me.type_onboarding_complete, false) or me.onboarding_step = 'complete') then return false; end if;
  if p_stage = 'subscribed' and not exists (
    select 1 from public.subscriptions s where s.user_id = v_uid and s.status = 'active' and s.plan not in ('basic', 'free', 'none')
  ) then return false; end if;
  v_cur := case rf.status when 'signed_up' then 1 when 'onboarded' then 2 when 'subscribed' then 3 else 0 end;
  v_new := case p_stage when 'onboarded' then 2 else 3 end;
  if v_new <= v_cur then return false; end if;
  v_amount := case p_stage when 'onboarded' then 3 else 10 end;
  v_desc := 'Friend ' || p_stage;
  update public.referrals set status = p_stage,
         onboarded_at = case when p_stage = 'onboarded' then now() else onboarded_at end,
         subscribed_at = case when p_stage = 'subscribed' then now() else subscribed_at end,
         reward_amount = coalesce(reward_amount, 0) + v_amount
   where id = rf.id;
  if not exists (select 1 from public.credit_transactions t where t.user_id = rf.referrer_id and t.referral_id = rf.id and t.description = v_desc) then
    perform public._grant_referral_credits(rf.referrer_id, v_amount, v_desc, rf.id);
  end if;
  perform public._award_referral_milestone(rf.referrer_id);
  return true;
end $$;

create or replace function public.spend_my_referral_credits(p_amount integer, p_description text) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); v_left integer;
begin
  if v_uid is null then raise exception 'Not authenticated' using errcode = '28000'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Invalid amount.'; end if;
  update public.users set referral_credits = referral_credits - p_amount
   where id = v_uid and coalesce(referral_credits, 0) >= p_amount returning referral_credits into v_left;
  if v_left is null then raise exception 'Insufficient credits'; end if;
  insert into public.credit_transactions (user_id, amount, type, description)
  values (v_uid, -p_amount, 'subscription_discount', left(coalesce(p_description, 'Credits applied'), 200));
  return v_left;
end $$;

-- 4. Function privileges --------------------------------------------------------------------------------------
do $$
declare f text;
begin
  foreach f in array array[
    'public.set_my_host_setup(text,text,boolean,boolean,text)', 'public.set_my_agent_plan(text)',
    'public.recompute_user_ratings(uuid)', 'public.is_platform_admin()',
    'public.admin_set_user_status(uuid,text)', 'public.admin_set_user_premium(uuid,timestamptz)',
    'public.admin_restrict_user(uuid,boolean,text)', 'public.claim_referral(text)',
    'public.advance_my_referral(text)', 'public.spend_my_referral_credits(integer,text)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  -- internal helpers: only the other definer functions call them
  revoke all on function public._grant_referral_credits(uuid, integer, text, uuid) from public, anon, authenticated;
  revoke all on function public._award_referral_milestone(uuid) from public, anon, authenticated;
end $$;
