-- Rollback for draft 193 (matching gaps). PROPOSED, NOT APPLIED. Run only after flipping MATCHING_GAPS_ENABLED and
-- HOST_MATCH_ALERTS_ENABLED back to false (and redeploying), so no code selects the columns being dropped.
begin;

-- 3. Host high-match alerts
drop table if exists public.host_match_alert_seen;
drop table if exists public.host_match_alert_digests;

-- 2. Listings
alter table public.listings drop constraint if exists listings_ideal_renter_prefs_check;
alter table public.listings drop column if exists ideal_renter_prefs;
drop function if exists public.ideal_renter_prefs_valid(jsonb);
alter table public.listings drop constraint if exists listings_lease_terms_offered_check;
alter table public.listings drop column if exists lease_terms_offered;   -- lease_term (single) was never changed

-- 1. Profiles. "No limit" goes back to the slider's old encoding (budget_max = 10001) so nobody loses their answer.
update public.profiles set budget_max = 10001 where budget_no_limit = true and budget_max is null;
drop index if exists public.profiles_updated_at_idx;
alter table public.profiles drop column if exists lease_flexible;
alter table public.profiles drop column if exists budget_no_limit;

commit;
