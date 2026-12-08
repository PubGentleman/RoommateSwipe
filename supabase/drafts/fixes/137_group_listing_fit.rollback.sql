-- Rollback for draft 137. Safe: only the fit cache is lost (v24 recomputes it; v23 never reads it).
-- Redeploy match-groups-to-listings v23 first (or v24 keeps trying to upsert and logs an error per listing; matching itself is unaffected).
drop table if exists public.group_listing_fit;
