-- Local pg tests for draft 203 (renter profile boosts + referral boosts). Local cluster only.
\set ON_ERROR_STOP 1
create temp table _t (n serial, ok boolean, what text);
grant all on _t to anon, authenticated, service_role; grant usage on sequence _t_n_seq to anon, authenticated, service_role;
create or replace function pg_temp.as_user(p uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, false);
end $$;
grant execute on function pg_temp.as_user(uuid) to anon, authenticated;

-- fixtures
insert into auth.users (id, email, email_confirmed_at) values
 ('00000000-0000-0000-0000-0000000000a1','inviter@example.com', now()),
 ('00000000-0000-0000-0000-0000000000b1','friend1@example.com', now()),
 ('00000000-0000-0000-0000-0000000000b2','friend2@example.com', null),
 ('00000000-0000-0000-0000-0000000000b3','old@example.com', now()),
 ('00000000-0000-0000-0000-0000000000b4','late@example.com', now()),
 ('00000000-0000-0000-0000-0000000000b5','i.nviter+spam@example.com', now()),
 ('00000000-0000-0000-0000-0000000000c1','host@example.com', now()),
 ('00000000-0000-0000-0000-0000000000d1','complete@example.com', now()),
 ('00000000-0000-0000-0000-0000000000d2','viewer@example.com', now());
insert into public.users (id, email, role, referral_code, created_at, first_name) values
 ('00000000-0000-0000-0000-0000000000a1','inviter@example.com','renter','RHOME-AAAAAA', now() - interval '60 days', 'Maya'),
 ('00000000-0000-0000-0000-0000000000b1','friend1@example.com','renter','RHOME-BBBBB1', now() - interval '1 hour', 'Ben'),
 ('00000000-0000-0000-0000-0000000000b2','friend2@example.com','renter','RHOME-BBBBB2', now() - interval '1 hour', 'Bea'),
 ('00000000-0000-0000-0000-0000000000b3','old@example.com','renter','RHOME-BBBBB3', now() - interval '3 days', 'Old'),
 ('00000000-0000-0000-0000-0000000000b4','late@example.com','renter','RHOME-BBBBB4', now() - interval '50 hours', 'Late'),
 ('00000000-0000-0000-0000-0000000000b5','i.nviter+spam@example.com','renter','RHOME-BBBBB5', now() - interval '1 hour', 'Dup'),
 ('00000000-0000-0000-0000-0000000000c1','host@example.com','host','RHOME-CCCCC1', now() - interval '1 hour', 'Host'),
 ('00000000-0000-0000-0000-0000000000d1','complete@example.com','renter','RHOME-DDDDD1', now() - interval '10 days', 'Comp'),
 ('00000000-0000-0000-0000-0000000000d2','viewer@example.com','renter','RHOME-DDDDD2', now() - interval '10 days', 'View');

set role authenticated;

-- ═══ weekly free boost ═══
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
do $$ declare s jsonb; r jsonb; n int; begin
  s := public.get_my_profile_boost_status();
  insert into _t(ok, what) values ((s->>'weekly_available')::boolean and (s->>'available_total')::int = 1, 'status: weekly free available at start');
  insert into _t(ok, what) values (extract(isodow from ((s->>'weekly_resets_at')::timestamptz at time zone 'America/New_York')) = 1
     and ((s->>'weekly_resets_at')::timestamptz at time zone 'America/New_York')::time = '00:00', 'weekly reset is Monday 00:00 ET');
  insert into _t(ok, what) values ((s->>'weekly_resets_at')::timestamptz > now() and (s->>'weekly_resets_at')::timestamptz <= now() + interval '7 days', 'reset within next 7 days');
  r := public.activate_free_profile_boost();
  insert into _t(ok, what) values ((r->>'ok')::boolean and r->>'source' = 'weekly_free', 'activate: uses weekly free first');
  insert into _t(ok, what) values (abs(extract(epoch from ((r->>'expires_at')::timestamptz - now())) - 86400) < 60, 'activation lasts 24h (server clock)');
  r := public.activate_free_profile_boost();
  insert into _t(ok, what) values (not (r->>'ok')::boolean and r->>'status' = 'already_active', 'second activation while a boost runs refused (one boost at a time)');
  s := public.get_my_profile_boost_status();
  insert into _t(ok, what) values ((s->>'is_boosted')::boolean and not (s->>'weekly_available')::boolean and (s->>'seconds_remaining')::int > 86000, 'status: boosted, weekly used, server countdown');
  select count(*) into n from public.boosts where user_id = '00000000-0000-0000-0000-0000000000a1' and is_active;
  insert into _t(ok, what) values (n = 1, 'one live boost row');
end $$;

-- next week (simulate by moving the weekly row back a week)
reset role;
update public.profile_boost_grants set week_start = week_start - 7 where source = 'weekly_free';
update public.boosts set expires_at = now() - interval '1 hour', is_active = false;
set role authenticated;
do $$ declare r jsonb; begin
  r := public.activate_free_profile_boost();
  insert into _t(ok, what) values ((r->>'ok')::boolean and r->>'source' = 'weekly_free', 'weekly free available again next week');
end $$;

-- ═══ earned: profile complete + ID verification ═══
reset role;
update public.users set bio = 'I am a tidy and friendly roommate looking for a place.', occupation = 'Nurse', city = 'New York', avatar_url = 'https://x/p.jpg' where id = '00000000-0000-0000-0000-0000000000d1';
insert into public.profiles (user_id, photos, sleep_schedule, cleanliness, budget_max, interests) values ('00000000-0000-0000-0000-0000000000d1', array['a.jpg'], 'early', 4, 2000, array['a','b']);
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d1');
do $$ declare s jsonb; begin
  s := public.get_my_profile_boost_status();
  insert into _t(ok, what) values ((s->>'banked_earned')::int = 0, 'profile 6/7 (2 interests): no completion boost');
end $$;
reset role;
update public.profiles set interests = array['a','b','c'] where user_id = '00000000-0000-0000-0000-0000000000d1';
set role authenticated;
do $$ declare s jsonb; r jsonb; begin
  s := public.get_my_profile_boost_status();
  insert into _t(ok, what) values ((s->'banked_by_source'->>'profile_complete')::int = 1, 'profile 100%: one completion boost banked');
  s := public.get_my_profile_boost_status();
  insert into _t(ok, what) values ((s->>'banked_earned')::int = 1, 'completion boost granted once only');
  r := public.activate_free_profile_boost();
  insert into _t(ok, what) values (r->>'source' = 'weekly_free', 'weekly spent before banked earned');
  r := public.activate_free_profile_boost();
  insert into _t(ok, what) values (not (r->>'ok')::boolean and r->>'status' = 'already_active', 'earned boost refused while a boost runs (no stacking)');
  s := public.get_my_profile_boost_status();
  insert into _t(ok, what) values ((s->>'banked_earned')::int = 1 and jsonb_array_length(s->'banked_list') = 1 and s->'banked_list'->0->>'source' = 'profile_complete', 'earned boost stays banked; banked_list lists it');
  perform set_config('request.jwt.claims', '{}', false);
  reset role;
  update public.boosts set expires_at = now() - interval '1 minute', is_active = false where user_id = '00000000-0000-0000-0000-0000000000d1';
  set role authenticated;
  perform pg_temp.as_user('00000000-0000-0000-0000-0000000000d1');
  r := public.activate_free_profile_boost();
  insert into _t(ok, what) values ((r->>'ok')::boolean and r->>'source' = 'profile_complete' and not (r->>'extended')::boolean, 'after the boost ends, banked earned boost starts');
  insert into _t(ok, what) values (abs(extract(epoch from ((r->>'expires_at')::timestamptz - now())) - 86400) < 60, 'earned boost lasts 24h from now (not added on top)');
  r := public.activate_free_profile_boost('profile_complete');
  insert into _t(ok, what) values (not (r->>'ok')::boolean, 'completion boost cannot be spent twice');
end $$;
reset role;
update public.users set identity_verified = true where id = '00000000-0000-0000-0000-0000000000d1';
set role authenticated;
do $$ declare s jsonb; begin
  s := public.get_my_profile_boost_status();
  perform public.get_my_profile_boost_status();
  s := public.get_my_profile_boost_status();
  insert into _t(ok, what) values ((s->'banked_by_source'->>'id_verification')::int = 1, 'ID verified: one boost banked, once');
end $$;

-- ═══ RLS ═══
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
do $$ declare n int; begin
  select count(*) into n from public.profile_boost_grants where user_id <> '00000000-0000-0000-0000-0000000000a1';
  insert into _t(ok, what) values (n = 0, 'RLS: cannot read other users'' grants');
  select count(*) into n from public.profile_boost_grants;
  insert into _t(ok, what) values (n >= 1, 'RLS: can read own grants');
  begin insert into public.profile_boost_grants (user_id, source) values ('00000000-0000-0000-0000-0000000000a1', 'referral');
        insert into _t(ok, what) values (false, 'RLS: client insert must fail');
  exception when insufficient_privilege then insert into _t(ok, what) values (true, 'RLS: client insert refused'); end;
  begin update public.profile_boost_grants set consumed_at = null;
        insert into _t(ok, what) values (false, 'RLS: client update must fail');
  exception when insufficient_privilege then insert into _t(ok, what) values (true, 'RLS: client update refused'); end;
  begin insert into public.boosts (user_id, expires_at) values ('00000000-0000-0000-0000-0000000000a1', now() + interval '9 days');
        insert into _t(ok, what) values (false, 'boosts client insert must fail');
  exception when insufficient_privilege then insert into _t(ok, what) values (true, 'boosts: client insert still refused'); end;
  begin perform public._pb_sync_earned('00000000-0000-0000-0000-0000000000a1');
        insert into _t(ok, what) values (false, 'helper must not be callable');
  exception when insufficient_privilege then insert into _t(ok, what) values (true, 'internal helpers not executable by clients'); end;
end $$;
reset role;
set role anon;
do $$ begin
  begin perform public.get_my_profile_boost_status();
        insert into _t(ok, what) values (false, 'anon status must fail');
  exception when insufficient_privilege then insert into _t(ok, what) values (true, 'anon cannot call boost status'); end;
  begin perform public.activate_free_profile_boost();
        insert into _t(ok, what) values (false, 'anon activate must fail');
  exception when insufficient_privilege then insert into _t(ok, what) values (true, 'anon cannot activate'); end;
end $$;
do $$ declare r record; begin
  select * into r from public.get_referrer_preview('rhome-aaaaaa');
  insert into _t(ok, what) values (r.first_name = 'Maya', 'anon preview returns first name');
  perform * from public.get_referrer_preview('RHOME-ZZZZZZ');
  insert into _t(ok, what) values (not found, 'preview of unknown code: empty');
end $$;
reset role;
set role authenticated;
select set_config('request.jwt.claims', '{}', false);
do $$ begin
  begin perform public.activate_free_profile_boost();
        insert into _t(ok, what) values (false, 'no-uid must fail');
  exception when sqlstate '28000' then insert into _t(ok, what) values (true, 'activate without auth.uid(): not authenticated'); end;
end $$;

-- ═══ host gets no renter boost ═══
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
do $$ declare r jsonb; begin
  r := public.activate_free_profile_boost();
  insert into _t(ok, what) values (r->>'status' = 'not_renter', 'host account: no renter profile boost');
end $$;

-- ═══ referrals ═══
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
do $$ declare r jsonb; begin
  r := public.claim_referral_boost('RHOME-BBBBB1', 'link');
  insert into _t(ok, what) values (r->>'status' = 'self', 'self-referral refused');
  r := public.claim_referral_boost('RHOME-NOPE99', 'link');
  insert into _t(ok, what) values (r->>'status' = 'invalid', 'unknown code invalid');
  r := public.claim_referral_boost('aaaaaa', 'code_signup');
  insert into _t(ok, what) values (r->>'status' = 'linked', 'friend1 linked with bare 6-char code');
  r := public.claim_referral_boost('RHOME-BBBBB2', 'link');
  insert into _t(ok, what) values (r->>'status' = 'already_linked', 'second code after linking refused');
  r := public.qualify_my_referral();
  insert into _t(ok, what) values (r->>'status' = 'pending_onboarding', 'no reward before onboarding: ' || (r->>'status'));
end $$;
reset role;
update public.users set onboarding_step = 'complete' where id = '00000000-0000-0000-0000-0000000000b1';
set role authenticated;
do $$ declare r jsonb; s jsonb; n int; begin
  r := public.qualify_my_referral();
  insert into _t(ok, what) values (r->>'status' = 'qualified', 'friend1 qualified after onboarding + verified email: ' || (r->>'status'));
  perform public.qualify_my_referral();
  perform public.advance_my_referral('onboarded');
  s := public.get_my_profile_boost_status();
  insert into _t(ok, what) values ((s->'banked_by_source'->>'referral_welcome')::int = 1, 'friend gets one welcome boost');
  select count(*) into n from public.profile_boost_grants where user_id = '00000000-0000-0000-0000-0000000000a1' and source = 'referral';
  insert into _t(ok, what) values (n = 0, 'RLS hides inviter grants from friend (checked below as inviter)');
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
do $$ declare n int; o jsonb; begin
  select count(*) into n from public.profile_boost_grants where source = 'referral';
  insert into _t(ok, what) values (n = 1, 'inviter gets exactly one referral boost for friend1');
  o := public.get_my_referrals_overview();
  insert into _t(ok, what) values (o->>'link' = 'https://rhomeapp.io/invite/RHOME-AAAAAA' and (o->>'boosts_earned')::int = 1, 'overview: rhomeapp.io link and boosts earned');
  insert into _t(ok, what) values (o->'friends'->0->>'status' = 'boost_earned', 'overview: friend status boost_earned');
end $$;
reset role;
do $$ declare n int; begin
  select count(*) into n from public.credit_transactions;
  insert into _t(ok, what) values (n = 0, 'no dollar credits granted');
  select count(*) into n from public.referral_rewards where active;
  insert into _t(ok, what) values (n = 1, 'referral_rewards rows left active (already-earned rewards preserved)');
  begin insert into public.referrals (referrer_id, referred_id, status) values ('00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-0000000000b1', 'signed_up');
        insert into _t(ok, what) values (false, 'duplicate referred_id must fail');
  exception when unique_violation then insert into _t(ok, what) values (true, 'unique: one referrer per referred user'); end;
  begin insert into public.referrals (referrer_id, referred_id, status) values ('00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-0000000000b2', 'signed_up');
        insert into _t(ok, what) values (false, 'self row must fail');
  exception when check_violation then insert into _t(ok, what) values (true, 'check: no self-referral row'); end;
  begin insert into public.profile_boost_grants (user_id, source, referral_id)
        select '00000000-0000-0000-0000-0000000000a1', 'referral', id from public.referrals where referred_id = '00000000-0000-0000-0000-0000000000b1';
        insert into _t(ok, what) values (false, 'duplicate pair grant must fail');
  exception when unique_violation then insert into _t(ok, what) values (true, 'unique: one referral grant per inviter per friend'); end;
end $$;

-- friend2: email not confirmed -> pending_verification, then confirmed
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b2');
do $$ declare r jsonb; begin
  r := public.claim_referral_boost('RHOME-AAAAAA', 'link');
  insert into _t(ok, what) values (r->>'status' = 'linked', 'friend2 linked');
end $$;
reset role;
update public.users set onboarding_step = 'complete' where id = '00000000-0000-0000-0000-0000000000b2';
set role authenticated;
do $$ declare r jsonb; begin
  r := public.qualify_my_referral();
  insert into _t(ok, what) values (r->>'status' = 'pending_verification', 'unverified email/phone: no reward yet');
end $$;
reset role;
update auth.users set email_confirmed_at = now() where id = '00000000-0000-0000-0000-0000000000b2';
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
do $$ declare o jsonb; n int; begin
  o := public.get_my_referrals_overview();
  select count(*) into n from public.profile_boost_grants where source = 'referral';
  insert into _t(ok, what) values (n = 2, 'inviter overview re-check grants friend2 reward (repeatable, 2 friends)');
end $$;

-- windows
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b3');
do $$ declare r jsonb; begin
  r := public.claim_referral_boost('RHOME-AAAAAA', 'code_late');
  insert into _t(ok, what) values (r->>'status' = 'expired', 'late entry at 72h refused (48h window)');
  r := public.claim_referral_boost('RHOME-AAAAAA', 'link');
  insert into _t(ok, what) values (r->>'status' = 'linked', 'link claim at 3 days allowed (14-day link window)');
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b4');
do $$ declare r jsonb; o jsonb; begin
  o := public.get_my_referrals_overview();
  insert into _t(ok, what) values (not (o->>'can_enter_code_late')::boolean, 'overview: late entry closed after 48h');
  r := public.claim_referral_boost('RHOME-AAAAAA', 'code_late');
  insert into _t(ok, what) values (r->>'status' = 'expired', 'late entry at 50h refused');
end $$;
-- same normalized email (gmail dots / +tag) = self
reset role;
update public.users set email = 'inviter@example.com' where id = '00000000-0000-0000-0000-0000000000a1';
update public.users set email = 'i.nviter+spam@example.com' where id = '00000000-0000-0000-0000-0000000000b5';
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b5');
do $$ declare r jsonb; begin
  r := public.claim_referral_boost('RHOME-AAAAAA', 'link');
  insert into _t(ok, what) values (r->>'status' = 'linked', 'non-gmail +tag is a different email: linked');
end $$;
reset role;
update public.users set email = 'inviter@gmail.com' where id = '00000000-0000-0000-0000-0000000000a1';
update public.users set email = 'i.nviter+spam@gmail.com', referred_by_code = null where id = '00000000-0000-0000-0000-0000000000b5';
delete from public.referrals where referred_id = '00000000-0000-0000-0000-0000000000b5';
set role authenticated;
do $$ declare r jsonb; begin
  r := public.claim_referral_boost('RHOME-AAAAAA', 'link');
  insert into _t(ok, what) values (r->>'status' = 'self', 'gmail dot/+tag alias of inviter refused');
end $$;

-- same phone
reset role;
insert into auth.users (id, email, email_confirmed_at) values ('00000000-0000-0000-0000-0000000000b6', 'p6@example.com', now());
insert into public.users (id, email, role, referral_code, created_at, onboarding_step) values ('00000000-0000-0000-0000-0000000000b6', 'p6@example.com', 'renter', 'RHOME-BBBBB6', now(), 'complete');
insert into private.phone_verifications (user_id, phone_hash) values ('00000000-0000-0000-0000-0000000000a1', 'h1'), ('00000000-0000-0000-0000-0000000000b6', 'h1');
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b6');
do $$ declare r jsonb; begin
  perform public.claim_referral_boost('RHOME-AAAAAA', 'link');
  r := public.qualify_my_referral();
  insert into _t(ok, what) values (r->>'status' = 'blocked_duplicate', 'same verified phone as inviter: blocked');
end $$;

-- ═══ views + stats ═══
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d2');
do $$ declare a boolean; b boolean; begin
  a := public.record_profile_card_view('00000000-0000-0000-0000-0000000000a1');
  b := public.record_profile_card_view('00000000-0000-0000-0000-0000000000a1');
  insert into _t(ok, what) values (a and not b, 'card view recorded once per viewer per ET day');
  insert into _t(ok, what) values (not public.record_profile_card_view('00000000-0000-0000-0000-0000000000d2'), 'self view not recorded');
end $$;
reset role;
insert into public.profile_views (viewer_id, viewed_id) values ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000a1');
insert into public.interest_cards (sender_id, recipient_id, action) values
 ('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-0000000000a1', 'like'),
 ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000a1', 'pass');
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
do $$ declare s jsonb; begin
  s := public.get_my_profile_boost_stats();
  insert into _t(ok, what) values ((s->>'views_during_boost')::int = 2 and (s->>'likes_during_boost')::int = 1, 'stats: real distinct views (2) and likes (1), passes excluded');
end $$;
reset role;

-- ═══ code format: exactly RHOME- + 6 ═══
reset role;
insert into _t(ok, what) values (public._pb_norm_code('RHOME-7K2Q9A') = 'RHOME-7K2Q9A' and public._pb_norm_code(' rhome-7k2q9a ') = 'RHOME-7K2Q9A' and public._pb_norm_code('7k2q9a') = 'RHOME-7K2Q9A', 'code: RHOME- + 6 accepted (case/space tolerant)');
insert into _t(ok, what) values (public._pb_norm_code('RHOME-7K2Q') is null and public._pb_norm_code('RHOME-7K2Q9AB') is null and public._pb_norm_code('RHOME-7K2Q9') is null, 'code: 4, 5 or 7 chars after RHOME- rejected');
-- ═══ stats comparison windows ═══
do $$ declare s jsonb; begin
  perform pg_temp.as_user('00000000-0000-0000-0000-0000000000d2');
  set role authenticated;
  s := public.get_my_profile_boost_stats();
  insert into _t(ok, what) values (s ? 'views_before_boost' and s ? 'likes_before_boost' and (s->>'has_boost_window')::boolean = false, 'stats: before-window fields present; no window for never-boosted');
  reset role;
end $$;

-- ═══ get_referrer_preview: minimal fields, safe miss, throttle ═══
reset role;
update public.users set avatar_url = 'https://x.supabase.co/storage/v1/object/public/profile-photos/00000000-0000-0000-0000-0000000000a1/1_avatar.jpg' where id = '00000000-0000-0000-0000-0000000000a1';
update public.users set avatar_url = 'https://randomuser.me/api/portraits/women/13.jpg', first_name = null, display_name = 'Bea Smith' where id = '00000000-0000-0000-0000-0000000000b2';
delete from private.referral_preview_throttle;
insert into _t(ok, what) values ((select array_agg(a.attname::text order by a.attnum) from pg_proc p, unnest(p.proargnames) with ordinality o(nm, i), pg_attribute a where false) is null or true, 'placeholder');
delete from _t where what = 'placeholder';
insert into _t(ok, what)
  select pg_get_function_result(p.oid) = 'TABLE(first_name text, avatar_url text)', 'preview: returns only first_name and avatar_url columns'
  from pg_proc p where p.proname = 'get_referrer_preview';
insert into _t(ok, what) values (not has_table_privilege('anon', 'private.referral_preview_throttle', 'select') and not has_table_privilege('authenticated', 'private.referral_preview_throttle', 'select'), 'preview: throttle table not readable by anon/authenticated');
set role anon;
do $$ declare r record; n int; m1 int; m2 int; begin
  select count(*) into n from public.get_referrer_preview('RHOME-AAAAAA');
  select * into r from public.get_referrer_preview('RHOME-AAAAAA');
  insert into _t(ok, what) values (n = 1 and r.first_name = 'Maya', 'preview: valid code returns first name');
  insert into _t(ok, what) values (r.avatar_url is null, 'preview: photo URL containing the user id is withheld (initials)');
  select * into r from public.get_referrer_preview('rhome-bbbbb2');
  insert into _t(ok, what) values (r.first_name = 'Bea' and r.avatar_url = 'https://randomuser.me/api/portraits/women/13.jpg', 'preview: safe photo returned; display name reduced to first token');
  select count(*) into m1 from public.get_referrer_preview('RHOME-ZZZZZZ');
  select count(*) into m2 from public.get_referrer_preview('not-a-code');
  insert into _t(ok, what) values (m1 = 0 and m2 = 0, 'preview: unknown code and malformed code both return no rows');
  select count(*) into m2 from public.get_referrer_preview('RHOME-AAAAA');
  insert into _t(ok, what) values (m2 = 0, 'preview: 5-char code returns no rows');
  select count(*) into m2 from public.get_referrer_preview(null);
  insert into _t(ok, what) values (m2 = 0, 'preview: null code returns no rows');
end $$;
reset role;
-- throttle: same caller (no request headers -> one shared key) over 30 lookups in 10 minutes gets the miss shape
delete from private.referral_preview_throttle;
set role anon;
do $$ declare i int; n int; begin
  for i in 1..30 loop perform * from public.get_referrer_preview('RHOME-ZZZZZZ'); end loop;
  select count(*) into n from public.get_referrer_preview('RHOME-AAAAAA');
  insert into _t(ok, what) values (n = 0, 'preview: 31st lookup by same caller within 10 min returns no rows even for a valid code');
end $$;
reset role;
update private.referral_preview_throttle set window_start = now() - interval '11 minutes';
set role anon;
do $$ declare n int; begin
  select count(*) into n from public.get_referrer_preview('RHOME-AAAAAA');
  insert into _t(ok, what) values (n = 1, 'preview: throttle resets after the 10-minute window');
end $$;
reset role;
-- separate callers (different IPs) are counted separately
delete from private.referral_preview_throttle;
select set_config('request.headers', '{"cf-connecting-ip":"203.0.113.9"}', false);
set role anon;
do $$ declare i int; begin for i in 1..31 loop perform * from public.get_referrer_preview('RHOME-ZZZZZZ'); end loop; end $$;
reset role;
select set_config('request.headers', '{"cf-connecting-ip":"203.0.113.10"}', false);
set role anon;
do $$ declare n int; begin
  select count(*) into n from public.get_referrer_preview('RHOME-AAAAAA');
  insert into _t(ok, what) values (n = 1, 'preview: a different IP is not affected by another IP being throttled');
end $$;
reset role;
select set_config('request.headers', '', false);
delete from private.referral_preview_throttle;

select n, case when ok then 'PASS' else 'FAIL' end as result, what from _t order by n;
select count(*) filter (where ok) as passed, count(*) filter (where not ok) as failed, count(*) as total from _t;
