-- 20261229234500_renter_profile_boosts.sql (was draft 203)
-- CTO-66 (Dec 29 2026). NOT APPLIED to prod. Do not apply without Elon's migration GO.
-- Free and earned renter profile boosts + two-sided referral boosts.
-- Additive: new table public.profile_boost_grants, new columns on public.referrals, new RPCs.
-- Replaces the bodies of claim_referral(text) and advance_my_referral(text) (same signatures) so the
-- old dollar subscription credits stop; users.referral_credits and spend_my_referral_credits stay as they are.
-- Paid profile boosts are untouched (apply_paid_profile_boost stays service_role only).
--
-- Rules
--  * Weekly free boost: 1 per renter per week. A week starts Monday 00:00 America/New_York and ends the next
--    Monday 00:00 ET (DST-safe: computed in ET wall-clock time). Unused weekly boosts do not roll over.
--  * Earned, one-time: profile_complete (server-side 100% using the same checklist as the app's
--    getCompletionPercentage), id_verification (users.identity_verified, locked server-written column).
--  * Referral, repeatable: +1 for the inviter per unique friend (source 'referral'), +1 once for the friend
--    (source 'referral_welcome'), when the friend is linked, finished onboarding and verified email or phone.
--  * Earned boosts are banked; activate_free_profile_boost spends one (weekly first, then oldest earned).
--    Each activation = 24h. Only one boost runs at a time: activation while a boost is live returns 'already_active' and spends nothing.
--  * Hosts/agents/companies get no renter profile boost (same role rule as apply_paid_profile_boost), except
--    hosts who opted into a roommate profile (users.roommate_profile_visible).

begin;

-- ───────────────────────────── grants table ─────────────────────────────
create table if not exists public.profile_boost_grants (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  source text not null check (source in ('weekly_free', 'profile_complete', 'id_verification', 'referral', 'referral_welcome')),
  referral_id uuid references public.referrals(id) on delete set null,
  week_start date,                       -- ET Monday, weekly_free only
  duration_hours integer not null default 24 check (duration_hours = 24),
  granted_at timestamptz not null default now(),
  consumed_at timestamptz,
  boost_started_at timestamptz,
  boost_expires_at timestamptz,
  constraint profile_boost_grants_week_ck check ((source = 'weekly_free') = (week_start is not null)),
  constraint profile_boost_grants_referral_ck check ((source = 'referral') or referral_id is null or source = 'referral_welcome')
);
create unique index if not exists profile_boost_grants_weekly_uq
  on public.profile_boost_grants (user_id, week_start) where source = 'weekly_free';
create unique index if not exists profile_boost_grants_once_uq
  on public.profile_boost_grants (user_id, source) where source in ('profile_complete', 'id_verification', 'referral_welcome');
create unique index if not exists profile_boost_grants_referral_uq
  on public.profile_boost_grants (user_id, referral_id) where source = 'referral' and referral_id is not null;
create index if not exists profile_boost_grants_user_idx on public.profile_boost_grants (user_id, consumed_at);

alter table public.profile_boost_grants enable row level security;
revoke all on public.profile_boost_grants from public, anon, authenticated;
grant select on public.profile_boost_grants to authenticated;
drop policy if exists "Users read own boost grants" on public.profile_boost_grants;
create policy "Users read own boost grants" on public.profile_boost_grants
  for select to authenticated using (user_id = (select auth.uid()));
-- No client INSERT/UPDATE/DELETE: rows are written only by the SECURITY DEFINER functions below.

-- ───────────────────────────── referrals columns + constraints ─────────────────────────────
alter table public.referrals add column if not exists link_source text;
alter table public.referrals add column if not exists qualified_at timestamptz;
alter table public.referrals add column if not exists reward_boost_granted_at timestamptz;
alter table public.referrals add column if not exists abuse_flag text;

do $$
begin
  if exists (select 1 from public.referrals where referred_id is not null group by referred_id having count(*) > 1) then
    raise exception 'referrals has duplicate referred_id rows; resolve before adding the unique index';
  end if;
end $$;
create unique index if not exists referrals_referred_unique on public.referrals (referred_id) where referred_id is not null;

alter table public.referrals drop constraint if exists referrals_no_self;
alter table public.referrals add constraint referrals_no_self check (referred_id is null or referred_id <> referrer_id) not valid;
alter table public.referrals validate constraint referrals_no_self;

-- Old dollar / Plus / Elite referral ladder: public.referral_rewards is left untouched (all rows stay as they are,
-- active flag included). Nothing already earned is voided or reduced: users.referral_credits and
-- credit_transactions are not modified by this migration.

-- ───────────────────────────── helpers (not callable by clients) ─────────────────────────────
create or replace function public._pb_is_renter(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when u.role in ('admin', 'support') then false
    when u.host_type = 'company' or u.role = 'company' then false
    when u.host_type = 'agent' or u.role = 'agent' then false
    when u.role = 'host' then coalesce((to_jsonb(u) ->> 'roommate_profile_visible')::boolean, false)
    else true end
  from public.users u where u.id = p_user
$$;

create or replace function public._pb_week_start_et(p_at timestamptz default now()) returns date
language sql stable set search_path = '' as $$
  select date_trunc('week', p_at at time zone 'America/New_York')::date
$$;

create or replace function public._pb_next_week_reset(p_at timestamptz default now()) returns timestamptz
language sql stable set search_path = '' as $$
  select ((public._pb_week_start_et(p_at) + 7)::timestamp) at time zone 'America/New_York'
$$;

create or replace function public._pb_norm_email(p_email text) returns text
language plpgsql immutable set search_path = '' as $$
declare e text := lower(btrim(coalesce(p_email, ''))); local text; dom text;
begin
  if e = '' or position('@' in e) = 0 then return nullif(e, ''); end if;
  local := split_part(e, '@', 1); dom := split_part(e, '@', 2);
  local := split_part(local, '+', 1);
  if dom in ('gmail.com', 'googlemail.com') then local := replace(local, '.', ''); dom := 'gmail.com'; end if;
  return local || '@' || dom;
end $$;

-- Same checklist as utils/profileReminderUtils.ts getCompletionPercentage (100 only when every item is done).
create or replace function public._pb_profile_complete(p_user uuid) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare u public.users; p public.profiles; st text; photo boolean;
begin
  select * into u from public.users where id = p_user;
  if u.id is null then return false; end if;
  select * into p from public.profiles where user_id = p_user order by created_at desc nulls last limit 1;
  st := coalesce(p.apartment_search_type, u.apartment_search_type);
  photo := coalesce(array_length(p.photos, 1), 0) > 0 or coalesce(btrim(u.avatar_url), '') <> '';
  if st is not null and st <> 'with_roommates' then
    return photo and length(btrim(coalesce(u.bio, ''))) >= 20 and u.birthday is not null;
  end if;
  return photo
    and length(btrim(coalesce(u.bio, ''))) >= 20
    and length(btrim(coalesce(u.occupation, ''))) > 0
    and coalesce(p.sleep_schedule, '') <> '' and p.cleanliness is not null
    and (p.budget_max is not null or p.budget_min is not null or p.budget_per_person_max is not null)
    and coalesce(array_length(p.interests, 1), 0) >= 3
    and (coalesce(u.city, '') <> '' or coalesce(u.neighborhood, '') <> '');
end $$;

-- Insert one-time earned grants the renter has qualified for. Idempotent.
create or replace function public._pb_sync_earned(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not coalesce(public._pb_is_renter(p_user), false) then return; end if;
  if public._pb_profile_complete(p_user) then
    insert into public.profile_boost_grants (user_id, source) values (p_user, 'profile_complete')
    on conflict do nothing;
  end if;
  if exists (select 1 from public.users where id = p_user and coalesce(identity_verified, false)) then
    insert into public.profile_boost_grants (user_id, source) values (p_user, 'id_verification')
    on conflict do nothing;
  end if;
end $$;

create or replace function public._pb_verified_contact(p_user uuid) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare ok boolean;
begin
  select (a.email_confirmed_at is not null or a.phone_confirmed_at is not null) into ok from auth.users a where a.id = p_user;
  if coalesce(ok, false) then return true; end if;
  if to_regclass('private.phone_verifications') is not null then
    execute 'select exists (select 1 from private.phone_verifications pv where pv.user_id = $1)' into ok using p_user;
  end if;
  return coalesce(ok, false);
end $$;

-- Qualify the caller's referral if every server condition holds; grant boosts once. Idempotent.
create or replace function public._pb_try_qualify(p_referred uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare rf public.referrals; me public.users; ref public.users; same_phone boolean := false;
begin
  select * into rf from public.referrals r where r.referred_id = p_referred for update;
  if rf.id is null then return 'not_linked'; end if;
  if rf.qualified_at is not null then return 'already_qualified'; end if;
  select * into me from public.users where id = p_referred;
  select * into ref from public.users where id = rf.referrer_id;
  if me.id is null or ref.id is null then return 'not_linked'; end if;
  if not coalesce(me.type_onboarding_complete, false) and coalesce(me.onboarding_step, '') <> 'complete' then return 'pending_onboarding'; end if; -- NULL-safe
  if not public._pb_verified_contact(p_referred) then return 'pending_verification'; end if;
  if coalesce(me.account_restricted, false) or coalesce(me.is_deleted, false)
     or coalesce(ref.account_restricted, false) or coalesce(ref.is_deleted, false) then return 'restricted'; end if;
  if public._pb_norm_email(me.email) is not distinct from public._pb_norm_email(ref.email) then
    update public.referrals set abuse_flag = 'same_email' where id = rf.id;
    return 'blocked_duplicate';
  end if;
  if to_regclass('private.phone_verifications') is not null then
    execute 'select exists (select 1 from private.phone_verifications a join private.phone_verifications b on a.phone_hash = b.phone_hash where a.user_id = $1 and b.user_id = $2)'
      into same_phone using p_referred, rf.referrer_id;
  end if;
  if not same_phone then
    select exists (select 1 from auth.users a join auth.users b on a.phone = b.phone
                    where a.id = p_referred and b.id = rf.referrer_id and coalesce(a.phone, '') <> '') into same_phone;
  end if;
  if same_phone then
    update public.referrals set abuse_flag = 'same_phone' where id = rf.id;
    return 'blocked_duplicate';
  end if;

  update public.referrals set qualified_at = now(), reward_boost_granted_at = now(),
         status = case when status = 'subscribed' then status else 'onboarded' end,
         onboarded_at = coalesce(onboarded_at, now())
   where id = rf.id;
  if coalesce(public._pb_is_renter(rf.referrer_id), false) then
    insert into public.profile_boost_grants (user_id, source, referral_id) values (rf.referrer_id, 'referral', rf.id)
    on conflict do nothing;
  end if;
  if coalesce(public._pb_is_renter(p_referred), false) then
    insert into public.profile_boost_grants (user_id, source, referral_id) values (p_referred, 'referral_welcome', rf.id)
    on conflict do nothing;
  end if;
  return 'qualified';
end $$;

-- ───────────────────────────── client RPCs ─────────────────────────────
create or replace function public.get_my_profile_boost_status() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_week date := public._pb_week_start_et(now());
  v_live boolean; v_exp timestamptz; v_weekly boolean; v_banked int; v_by jsonb; v_renter boolean;
  v_ref_earned int;
begin
  if v_uid is null then raise exception 'Not authenticated' using errcode = '28000'; end if;
  -- Catch a referral reward whose client call was missed.
  perform public._pb_try_qualify(v_uid);
  perform public._pb_sync_earned(v_uid);
  v_renter := coalesce(public._pb_is_renter(v_uid), false);
  select coalesce(bool_or(b.is_active and b.expires_at > now()), false),
         max(b.expires_at) filter (where b.is_active and b.expires_at > now())
    into v_live, v_exp from public.boosts b where b.user_id = v_uid;
  v_weekly := v_renter and not exists (select 1 from public.profile_boost_grants g
                                        where g.user_id = v_uid and g.source = 'weekly_free' and g.week_start = v_week);
  select count(*), coalesce(jsonb_object_agg(source, n), '{}'::jsonb) into v_banked, v_by
    from (select source, count(*) n from public.profile_boost_grants
           where user_id = v_uid and consumed_at is null and source <> 'weekly_free' group by source) s;
  select count(*) into v_ref_earned from public.profile_boost_grants
   where user_id = v_uid and source in ('referral', 'referral_welcome');
  return jsonb_build_object(
    'eligible', v_renter,
    'is_boosted', v_live,
    'expires_at', v_exp,
    'server_now', now(),
    'seconds_remaining', case when v_live then greatest(0, floor(extract(epoch from (v_exp - now()))))::int else 0 end,
    'weekly_available', v_weekly,
    'week_start_et', v_week,
    'weekly_resets_at', public._pb_next_week_reset(now()),
    'banked_earned', case when v_renter then v_banked else 0 end,
    'banked_by_source', v_by,
    'referral_boosts_earned', v_ref_earned,
    'available_total', case when v_renter then (case when v_weekly then 1 else 0 end) + v_banked else 0 end,
    'paid_boosts', 'coming_soon',
    'profile_complete', public._pb_profile_complete(v_uid),
    'banked_list', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', g.id, 'source', g.source, 'granted_at', g.granted_at,
               'friend_first_name', case when g.source = 'referral' then (
                  select nullif(split_part(coalesce(nullif(btrim(u.first_name), ''), nullif(btrim(u.display_name), ''), ''), ' ', 1), '')
                    from public.referrals r join public.users u on u.id = r.referred_id where r.id = g.referral_id) end)
             order by g.granted_at, g.id)
        from public.profile_boost_grants g
       where g.user_id = v_uid and g.consumed_at is null and g.source <> 'weekly_free'), '[]'::jsonb),
    'last_boost_started_at', (select g.boost_started_at from public.profile_boost_grants g
                               where g.user_id = v_uid and g.boost_started_at is not null order by g.consumed_at desc limit 1),
    'last_boost_ended_at', (select g.boost_expires_at from public.profile_boost_grants g
                             where g.user_id = v_uid and g.boost_started_at is not null order by g.consumed_at desc limit 1)
  );
end $$;

-- Spend one free/earned boost. p_source: null = weekly first, then oldest banked earned; or a specific source.
create or replace function public.activate_free_profile_boost(p_source text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_week date := public._pb_week_start_et(now());
  v_grant uuid; v_src text; v_boost uuid; v_until timestamptz; v_exp timestamptz;
begin
  if v_uid is null then raise exception 'Not authenticated' using errcode = '28000'; end if;
  if p_source is not null and p_source not in ('weekly_free', 'profile_complete', 'id_verification', 'referral', 'referral_welcome', 'earned') then
    raise exception 'Unknown boost source' using errcode = '22023';
  end if;
  if not coalesce(public._pb_is_renter(v_uid), false) then
    return jsonb_build_object('ok', false, 'status', 'not_renter');
  end if;
  if exists (select 1 from public.users where id = v_uid and (coalesce(account_restricted, false) or coalesce(is_deleted, false))) then
    return jsonb_build_object('ok', false, 'status', 'restricted');
  end if;
  perform pg_advisory_xact_lock(hashtext('profileboost:user:' || v_uid::text));
  perform public._pb_try_qualify(v_uid);
  perform public._pb_sync_earned(v_uid);

  -- One boost runs at a time: never extend or stack. Earned boosts stay banked until the current boost ends.
  if exists (select 1 from public.boosts b where b.user_id = v_uid and b.is_active and b.expires_at > now()) then
    return jsonb_build_object('ok', false, 'status', 'already_active',
      'expires_at', (select max(b.expires_at) from public.boosts b where b.user_id = v_uid and b.is_active and b.expires_at > now()),
      'server_now', now());
  end if;

  if (p_source is null or p_source = 'weekly_free') and not exists (
       select 1 from public.profile_boost_grants where user_id = v_uid and source = 'weekly_free' and week_start = v_week) then
    insert into public.profile_boost_grants (user_id, source, week_start, consumed_at)
    values (v_uid, 'weekly_free', v_week, now())
    on conflict do nothing
    returning id into v_grant;
    if v_grant is not null then v_src := 'weekly_free'; end if;
  end if;

  if v_grant is null and (p_source is null or p_source <> 'weekly_free') then
    select id, source into v_grant, v_src from public.profile_boost_grants
     where user_id = v_uid and consumed_at is null and source <> 'weekly_free'
       and (p_source is null or p_source = 'earned' or source = p_source)
     order by granted_at, id limit 1 for update;
    if v_grant is not null then
      update public.profile_boost_grants set consumed_at = now() where id = v_grant;
    end if;
  end if;

  if v_grant is null then
    return jsonb_build_object('ok', false, 'status', 'none_available',
      'weekly_resets_at', public._pb_next_week_reset(now()));
  end if;

  select b.id, case when b.is_active and b.expires_at > now() then b.expires_at end
    into v_boost, v_until from public.boosts b where b.user_id = v_uid
   order by (b.is_active and b.expires_at > now()) desc, b.expires_at desc limit 1 for update;
  v_until := null; -- one at a time: a new boost always starts now
  v_exp := now() + interval '24 hours';
  if v_boost is null then
    insert into public.boosts (user_id, is_active, expires_at, duration_hours) values (v_uid, true, v_exp, 24) returning id into v_boost;
  else
    update public.boosts set is_active = true, expires_at = v_exp, duration_hours = 24 where id = v_boost;
    update public.boosts set is_active = false where user_id = v_uid and id <> v_boost and is_active;
  end if;
  update public.profile_boost_grants set boost_started_at = coalesce(v_until, now()), boost_expires_at = v_exp where id = v_grant;

  return jsonb_build_object('ok', true, 'status', 'activated', 'source', v_src, 'expires_at', v_exp,
    'server_now', now(), 'seconds_remaining', floor(extract(epoch from (v_exp - now())))::int,
    'extended', false);
end $$;

-- Real stats only: distinct viewers and likes received, during the current boost or the most recent one.
create or replace function public.get_my_profile_boost_stats() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); g public.profile_boost_grants; v_views int := 0; v_likes int := 0;
        v_all_views int := 0; b public.boosts; v_start timestamptz; v_end timestamptz;
        v_finished boolean := false; v_cmp_len interval; v_bstart timestamptz; v_views_before int := 0; v_likes_before int := 0;
begin
  if v_uid is null then raise exception 'Not authenticated' using errcode = '28000'; end if;
  select * into g from public.profile_boost_grants
   where user_id = v_uid and boost_started_at is not null order by consumed_at desc limit 1;
  if g.id is not null then v_start := g.boost_started_at; v_end := g.boost_expires_at;
  else
    select * into b from public.boosts where user_id = v_uid order by expires_at desc limit 1;
    if b.id is not null then
      v_end := b.expires_at; v_start := b.expires_at - make_interval(hours => coalesce(b.duration_hours, 24));
    end if;
  end if;
  if v_start is not null then
    select count(distinct viewer_id) into v_views from public.profile_views
     where viewed_id = v_uid and viewer_id <> v_uid and created_at >= v_start and created_at < least(v_end, now());
    select count(*) into v_likes from public.interest_cards
     where recipient_id = v_uid and action in ('like', 'super_interest') and created_at >= v_start and created_at < least(v_end, now());
  end if;
  select count(distinct viewer_id) into v_all_views from public.profile_views
   where viewed_id = v_uid and viewer_id <> v_uid and created_at >= now() - interval '7 days';
  -- Comparison window: in progress -> the same number of elapsed hours right before the boost started;
  -- finished -> the 24 hours before the boost started.
  v_finished := v_start is not null and v_end <= now();
  if v_start is not null then
    v_cmp_len := case when v_finished then v_end - v_start else least(now(), v_end) - v_start end;
    v_bstart := v_start - v_cmp_len;
    select count(distinct viewer_id) into v_views_before from public.profile_views
     where viewed_id = v_uid and viewer_id <> v_uid and created_at >= v_bstart and created_at < v_start;
    select count(*) into v_likes_before from public.interest_cards
     where recipient_id = v_uid and action in ('like', 'super_interest') and created_at >= v_bstart and created_at < v_start;
  end if;
  return jsonb_build_object('has_boost_window', v_start is not null, 'window_start', v_start, 'window_end', v_end,
    'finished', coalesce(v_finished, false),
    'views_during_boost', v_views, 'likes_during_boost', v_likes, 'views_last_7_days', v_all_views,
    'before_start', v_bstart, 'views_before_boost', v_views_before, 'likes_before_boost', v_likes_before,
    'views_multiplier', case when v_views_before > 0 then round(v_views::numeric / v_views_before, 1) end,
    'likes_multiplier', case when v_likes_before > 0 then round(v_likes::numeric / v_likes_before, 1) end,
    'server_now', now());
end $$;

-- Record that the caller saw someone's roommate card / profile. One row per viewer per viewed person per ET day.
create or replace function public.record_profile_card_view(p_viewed uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid());
begin
  if v_uid is null or p_viewed is null or p_viewed = v_uid then return false; end if;
  if not exists (select 1 from public.users where id = p_viewed) then return false; end if;
  perform pg_advisory_xact_lock(hashtext('pv:' || v_uid::text || ':' || p_viewed::text));
  if exists (select 1 from public.profile_views
              where viewer_id = v_uid and viewed_id = p_viewed
                and (created_at at time zone 'America/New_York')::date = (now() at time zone 'America/New_York')::date) then
    return false;
  end if;
  insert into public.profile_views (viewer_id, viewed_id) values (v_uid, p_viewed);
  return true;
end $$;

-- Normalize: trim, uppercase, add RHOME- when only the 6 characters were typed.
create or replace function public._pb_norm_code(p_code text) returns text
language plpgsql immutable set search_path = '' as $$
declare s text := upper(regexp_replace(coalesce(p_code, ''), '\s', '', 'g'));
begin
  if s ~ '^[A-Z0-9]{6}$' then s := 'RHOME-' || s; end if;
  if s !~ '^RHOME-[A-Z0-9]{6}$' then return null; end if; -- exactly RHOME- + 6
  return s;
end $$;

-- Link the caller to a referrer. Returns jsonb {status}. No dollar credits.
-- p_source: 'link' | 'code_signup' | 'web' (account under 14 days) or 'code_late' (under 48 hours).
create or replace function public.claim_referral_boost(p_code text, p_source text default 'link') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  me public.users; v_code text; v_ref uuid; v_rid uuid; v_window interval;
begin
  if v_uid is null then raise exception 'Not authenticated' using errcode = '28000'; end if;
  perform pg_advisory_xact_lock(hashtext('referral:claim:' || v_uid::text));
  select * into me from public.users where id = v_uid;
  if me.id is null then return jsonb_build_object('status', 'invalid'); end if;
  if exists (select 1 from public.referrals r where r.referred_id = v_uid) or coalesce(me.referred_by_code, '') <> '' then
    perform public._pb_try_qualify(v_uid);
    return jsonb_build_object('status', 'already_linked');
  end if;
  v_window := case when p_source = 'code_late' then interval '48 hours' else interval '14 days' end;
  if me.created_at < now() - v_window then return jsonb_build_object('status', 'expired'); end if;
  v_code := public._pb_norm_code(p_code);
  if v_code is null then return jsonb_build_object('status', 'invalid'); end if;
  select u.id into v_ref from public.users u where upper(u.referral_code) = v_code limit 1;
  if v_ref is null then return jsonb_build_object('status', 'invalid'); end if;
  if v_ref = v_uid then return jsonb_build_object('status', 'self'); end if;
  if public._pb_norm_email(me.email) is not distinct from public._pb_norm_email((select email from public.users where id = v_ref)) then
    return jsonb_build_object('status', 'self');
  end if;

  select r.id into v_rid from public.referrals r
   where r.referrer_id = v_ref and r.referred_id is null and public._pb_norm_email(r.referred_email) = public._pb_norm_email(me.email)
   limit 1;
  begin
    if v_rid is not null then
      update public.referrals set referred_id = v_uid, status = 'signed_up', signed_up_at = now(),
             link_source = coalesce(p_source, 'link') where id = v_rid;
    else
      insert into public.referrals (referrer_id, referred_id, invite_method, status, signed_up_at, link_source)
      values (v_ref, v_uid, 'link', 'signed_up', now(), coalesce(p_source, 'link')) returning id into v_rid;
    end if;
  exception when unique_violation then
    return jsonb_build_object('status', 'already_linked');
  end;
  update public.users set referred_by_code = v_code where id = v_uid;
  perform public._pb_try_qualify(v_uid);
  return jsonb_build_object('status', 'linked');
end $$;

-- Back-compat for existing clients: same signature, now boost rules and no $2 credit.
create or replace function public.claim_referral(p_code text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  return (public.claim_referral_boost(p_code, 'link') ->> 'status') = 'linked';
end $$;

create or replace function public.qualify_my_referral() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'Not authenticated' using errcode = '28000'; end if;
  return jsonb_build_object('status', public._pb_try_qualify(v_uid));
end $$;

-- Back-compat: onboarding hook. No $3 / $10 credits any more.
create or replace function public.advance_my_referral(p_stage text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'Not authenticated' using errcode = '28000'; end if;
  if p_stage not in ('onboarded', 'subscribed') then raise exception 'Unknown stage.'; end if;
  return public._pb_try_qualify(v_uid) = 'qualified';
end $$;

-- Public preview for /invite/:code: first name + avatar only.
-- Per-caller throttle for the public preview (no add-ons needed). Key = sha256 of the caller IP from the
-- request headers (cf-connecting-ip, else first x-forwarded-for), or the user id when signed in.
create table if not exists private.referral_preview_throttle (
  caller_key text primary key,
  window_start timestamptz not null default now(),
  hits integer not null default 0
);
alter table private.referral_preview_throttle enable row level security;
revoke all on table private.referral_preview_throttle from public, anon, authenticated;

-- Public preview for /invite/:code. Returns ONLY the inviter's first name and a photo URL, and only when the photo
-- URL does not contain the inviter's user id (storage paths like profile-photos/<uid>/... are withheld; the client
-- then shows initials). Invalid format, unknown code and throttled callers all return no rows, so a miss never
-- reveals whether a code exists. Limit: 30 lookups per caller per 10 minutes.
create or replace function public.get_referrer_preview(p_code text)
returns table (first_name text, avatar_url text)
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_code text := public._pb_norm_code(p_code);
  v_headers json;
  v_ip text;
  v_key text;
  v_hits integer;
  v_first text;
  v_avatar text;
  v_uid uuid;
begin
  begin
    v_headers := nullif(current_setting('request.headers', true), '')::json;
  exception when others then
    v_headers := null;
  end;
  v_ip := coalesce(nullif(v_headers->>'cf-connecting-ip', ''), nullif(split_part(coalesce(v_headers->>'x-forwarded-for', ''), ',', 1), ''));
  v_key := encode(extensions.digest(coalesce('ip:' || btrim(v_ip), 'uid:' || (select auth.uid())::text, 'anon'), 'sha256'), 'hex');

  insert into private.referral_preview_throttle as t (caller_key, window_start, hits)
  values (v_key, now(), 1)
  on conflict (caller_key) do update
    set hits = case when t.window_start < now() - interval '10 minutes' then 1 else t.hits + 1 end,
        window_start = case when t.window_start < now() - interval '10 minutes' then now() else t.window_start end
  returning t.hits into v_hits;

  -- Always run the same lookup (constant shape), then blank the result for bad format, unknown code or throttle.
  select u.id,
         nullif(split_part(coalesce(nullif(btrim(u.first_name), ''), nullif(btrim(u.display_name), ''), ''), ' ', 1), ''),
         u.avatar_url
    into v_uid, v_first, v_avatar
    from public.users u
   where v_code is not null
     and upper(u.referral_code) = v_code
     and not coalesce(u.is_deleted, false)
   limit 1;

  if v_uid is null or v_hits > 30 then
    return; -- no rows: identical for invalid format, unknown code and throttled caller
  end if;
  if v_first like '%@%' then v_first := null; end if;
  if v_avatar is not null and position(v_uid::text in lower(v_avatar)) > 0 then v_avatar := null; end if;
  return query select v_first, v_avatar;
end $$;

create or replace function public.get_my_referrals_overview() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); me public.users; v_friends jsonb; v_linked record;
begin
  if v_uid is null then raise exception 'Not authenticated' using errcode = '28000'; end if;
  select * into me from public.users where id = v_uid;
  -- Re-check friends who may have qualified since (missed client calls).
  perform public._pb_try_qualify(r.referred_id) from public.referrals r
    where r.referrer_id = v_uid and r.referred_id is not null and r.qualified_at is null;
  select coalesce(jsonb_agg(jsonb_build_object(
           'referral_id', r.id,
           'first_name', nullif(split_part(coalesce(nullif(btrim(u.first_name), ''), nullif(btrim(u.display_name), ''), ''), ' ', 1), ''),
           'avatar_url', u.avatar_url,
           'status', case when r.qualified_at is not null then 'boost_earned'
                          when r.referred_id is not null then 'joined' else 'pending' end,
           'created_at', r.created_at) order by r.created_at desc), '[]'::jsonb)
    into v_friends
    from public.referrals r left join public.users u on u.id = r.referred_id
   where r.referrer_id = v_uid and (r.referred_id is not null or r.referred_email is not null or r.referred_phone is not null);
  select r.referrer_id, r.qualified_at into v_linked from public.referrals r where r.referred_id = v_uid limit 1;
  return jsonb_build_object(
    'code', me.referral_code,
    'link', 'https://rhomeapp.io/invite/' || coalesce(me.referral_code, ''),
    'friends', v_friends,
    'boosts_earned', (select count(*) from public.profile_boost_grants where user_id = v_uid and source = 'referral'),
    'invited_by_linked', v_linked.referrer_id is not null,
    'can_enter_code_late', v_linked.referrer_id is null and coalesce(me.referred_by_code, '') = '' and me.created_at >= now() - interval '48 hours',
    'late_entry_until', me.created_at + interval '48 hours'
  );
end $$;

-- ───────────────────────────── privileges ─────────────────────────────
revoke all on function public._pb_is_renter(uuid) from public, anon, authenticated;
revoke all on function public._pb_sync_earned(uuid) from public, anon, authenticated;
revoke all on function public._pb_verified_contact(uuid) from public, anon, authenticated;
revoke all on function public._pb_try_qualify(uuid) from public, anon, authenticated;
revoke all on function public._pb_profile_complete(uuid) from public, anon, authenticated;
revoke all on function public._pb_norm_email(text) from public, anon, authenticated;
revoke all on function public._pb_norm_code(text) from public, anon, authenticated;

revoke all on function public.get_my_profile_boost_status() from public, anon;
revoke all on function public.activate_free_profile_boost(text) from public, anon;
revoke all on function public.get_my_profile_boost_stats() from public, anon;
revoke all on function public.record_profile_card_view(uuid) from public, anon;
revoke all on function public.claim_referral_boost(text, text) from public, anon;
revoke all on function public.qualify_my_referral() from public, anon;
revoke all on function public.get_my_referrals_overview() from public, anon;
revoke all on function public.get_referrer_preview(text) from public;

grant execute on function public.get_my_profile_boost_status() to authenticated;
grant execute on function public.activate_free_profile_boost(text) to authenticated;
grant execute on function public.get_my_profile_boost_stats() to authenticated;
grant execute on function public.record_profile_card_view(uuid) to authenticated;
grant execute on function public.claim_referral_boost(text, text) to authenticated;
grant execute on function public.qualify_my_referral() to authenticated;
grant execute on function public.get_my_referrals_overview() to authenticated;
grant execute on function public.get_referrer_preview(text) to anon, authenticated;

commit;
