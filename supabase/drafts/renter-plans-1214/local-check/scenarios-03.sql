\set ON_ERROR_STOP 0
-- 03: renter plans tracked separately from host plans + monthly boost for opted-in hosts. Runs first (before draft 191's column).
-- Users: f7 = host on a paid 'pro' host plan, f8 = renter.
\echo '=== 03: a host on a paid host plan can hold a renter plan'
insert into users values ('00000000-0000-0000-0000-0000000000f7','host','individual'), ('00000000-0000-0000-0000-0000000000f8','renter',null);
insert into subscriptions values ('00000000-0000-0000-0000-0000000000f7','pro','active', now() + interval '20 days');
update app_config set value = true where key = 'renter_paywall_enabled';
\echo 'column missing: host exempt, profile boost refused (expect 42501 error)'
select private.renter_tier('00000000-0000-0000-0000-0000000000f7') as tier_no_column;
select public.apply_paid_profile_boost('00000000-0000-0000-0000-0000000000f7','quick',24,now(),0,'t:nocol');
\echo 'draft 191 column added, host opts in'
alter table users add column roommate_profile_visible boolean default false;
update users set roommate_profile_visible = true where id = '00000000-0000-0000-0000-0000000000f7';
select private.renter_tier('00000000-0000-0000-0000-0000000000f7') as tier_opted_in_host_plan_only;
select public.apply_renter_plan_subscription('00000000-0000-0000-0000-0000000000f7','elite','active','stripe', now() + interval '30 days', false, 'cus_h', 'sub_h1') as stripe_apply;
select private.renter_tier('00000000-0000-0000-0000-0000000000f7') as tier_after_renter_elite;
select plan as host_plan_row_plan, status as host_plan_row_status from subscriptions where user_id = '00000000-0000-0000-0000-0000000000f7';
select public.apply_renter_plan_subscription('00000000-0000-0000-0000-0000000000f7','plus','active','revenuecat', now() + interval '30 days', false, null, null, 'rhome_plus_monthly') as rc_over_live_stripe;
select public.apply_renter_plan_subscription('00000000-0000-0000-0000-0000000000f7','elite','active','stripe', now() + interval '30 days', false, 'cus_h', 'sub_OTHER') as stale_other_stripe_sub;
\echo 'monthly grant includes the host; the host claims the Elite boost'
select private.grant_elite_monthly_boosts() as granted;
delete from cur; insert into cur values ('00000000-0000-0000-0000-0000000000f7');
select (public.claim_my_elite_boost()) ->> 'status' as host_claim;
select count(*) as host_live_boosts from boosts where user_id = '00000000-0000-0000-0000-0000000000f7' and is_active;
\echo 'host opts out: boost refused again (expect 42501 error)'
update users set roommate_profile_visible = false where id = '00000000-0000-0000-0000-0000000000f7';
select public.apply_paid_profile_boost('00000000-0000-0000-0000-0000000000f7','quick',24,now(),0,'t:optout');
update users set roommate_profile_visible = true where id = '00000000-0000-0000-0000-0000000000f7';
\echo 'renter: Plus from the App Store, then cancelled'
select public.apply_renter_plan_subscription('00000000-0000-0000-0000-0000000000f8','plus','active','revenuecat', now() + interval '30 days', false, null, null, 'rhome_plus_monthly') as rc_apply;
select private.renter_tier('00000000-0000-0000-0000-0000000000f8') as renter_tier_plus;
select public.apply_renter_plan_subscription('00000000-0000-0000-0000-0000000000f8','plus','cancelled','revenuecat', now(), false) as rc_cancel;
select private.renter_tier('00000000-0000-0000-0000-0000000000f8') as renter_tier_after_cancel;
\echo 'clients: read own row only, cannot write (expect 2 permission errors)'
grant select on cur to authenticated;
set role authenticated;
select count(*) as rows_visible_to_host from renter_plan_subscriptions;
insert into renter_plan_subscriptions(user_id, plan, status, provider) values ('00000000-0000-0000-0000-0000000000f8','elite','active','stripe');
select public.apply_renter_plan_subscription('00000000-0000-0000-0000-0000000000f8','elite','active','stripe');
reset role;
\echo 'host stripe sub cancelled: host plan row untouched'
select public.apply_renter_plan_subscription('00000000-0000-0000-0000-0000000000f7','elite','cancelled','stripe', now(), false, 'cus_h', 'sub_h1') as stripe_cancel;
select private.renter_tier('00000000-0000-0000-0000-0000000000f7') as host_tier_after_cancel, (select plan from subscriptions where user_id = '00000000-0000-0000-0000-0000000000f7') as host_plan_still;
-- reset for the 01 / 02 scenario files
update app_config set value = false where key = 'renter_paywall_enabled';
delete from cur;
alter table users drop column roommate_profile_visible;
