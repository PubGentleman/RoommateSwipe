-- 203_renter_profile_boosts.rollback.sql  (DRAFT rollback for 203; NOT APPLIED)
-- Restores the production bodies of claim_referral(text) and advance_my_referral(text) (as read from prod Dec 29 2026),
-- re-activates the referral_rewards rows, drops the new RPCs/helpers and public.profile_boost_grants,
-- and removes the added referrals columns and constraints.
begin;

create or replace function public.claim_referral(p_code text)
 returns boolean language plpgsql security definer set search_path to '' as $function$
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
end $function$;

create or replace function public.advance_my_referral(p_stage text)
 returns boolean language plpgsql security definer set search_path to '' as $function$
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
end $function$;

drop function if exists public.get_my_referrals_overview();
drop function if exists public.get_referrer_preview(text);
drop function if exists public.qualify_my_referral();
drop function if exists public.claim_referral_boost(text, text);
drop function if exists public.record_profile_card_view(uuid);
drop function if exists public.get_my_profile_boost_stats();
drop function if exists public.activate_free_profile_boost(text);
drop function if exists public.get_my_profile_boost_status();
drop function if exists public._pb_try_qualify(uuid);
drop function if exists public._pb_verified_contact(uuid);
drop function if exists public._pb_sync_earned(uuid);
drop function if exists public._pb_profile_complete(uuid);
drop function if exists public._pb_norm_email(text);
drop function if exists public._pb_norm_code(text);
drop function if exists public._pb_next_week_reset(timestamptz);
drop function if exists public._pb_week_start_et(timestamptz);
drop function if exists public._pb_is_renter(uuid);
drop table if exists public.profile_boost_grants;
alter table public.referrals drop constraint if exists referrals_no_self;
drop index if exists public.referrals_referred_unique;
alter table public.referrals drop column if exists link_source;
alter table public.referrals drop column if exists qualified_at;
alter table public.referrals drop column if exists reward_boost_granted_at;
alter table public.referrals drop column if exists abuse_flag;
-- referral_rewards.active is not restored automatically (7 rows were active before); re-enable by hand if needed.
commit;
