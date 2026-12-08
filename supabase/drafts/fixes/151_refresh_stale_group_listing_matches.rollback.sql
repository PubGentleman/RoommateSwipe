-- Rollback for draft 151 (refresh stale group-to-listing matches).
-- Drops the event triggers and helper functions and the restrictive "retired hidden" policy.
-- The three bookkeeping columns (match_state, retired_at, retired_reason, score_refreshed_at) are KEPT so history is not lost;
-- they are inert once the triggers and policy are gone (default 'matched' on every row is not restored; rows keep their state,
-- but without the policy nothing is hidden). To also drop the columns, see the optional block at the end.
drop trigger if exists glm_refresh_on_group_members on public.group_members;
drop trigger if exists glm_refresh_on_groups on public.groups;
drop trigger if exists glm_refresh_on_profiles on public.profiles;
drop trigger if exists glm_refresh_on_commute_prefs on public.renter_commute_prefs;
drop trigger if exists glm_refresh_on_listings on public.listings;
drop trigger if exists glm_refresh_on_users on public.users;

drop policy if exists "Retired group matches are hidden" on public.group_listing_matches;

drop function if exists private.glm_trg_group_members();
drop function if exists private.glm_trg_groups();
drop function if exists private.glm_trg_profiles();
drop function if exists private.glm_trg_commute_prefs();
drop function if exists private.glm_trg_listings();
drop function if exists private.glm_trg_users();
drop function if exists private.glm_refresh_safe(uuid[], uuid[]);
drop function if exists private.refresh_group_listing_matches(uuid[], uuid[]);
drop function if exists private.glm_evaluate(uuid, uuid);
drop function if exists private.glm_stations_near(double precision, double precision);
drop function if exists private.glm_haversine_miles(double precision, double precision, double precision, double precision);
drop function if exists private.glm_coord(jsonb, text[]);
drop function if exists private.glm_neighborhood_trains(text);
drop function if exists private.glm_station_nodes();

-- Optional (destructive to the stored state only):
-- alter table public.group_listing_matches drop constraint if exists group_listing_matches_match_state_check;
-- alter table public.group_listing_matches drop column if exists match_state, drop column if exists retired_at,
--   drop column if exists retired_reason, drop column if exists score_refreshed_at;
drop function if exists public.refresh_group_listing_matches(uuid, uuid);
