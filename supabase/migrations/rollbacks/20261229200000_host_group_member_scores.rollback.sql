-- Rollback for 20261229200000_host_group_member_scores.sql
-- Drops only objects created by that migration. No data is touched.
-- The client treats a missing RPC as "no member pills", so the app keeps working after rollback.
begin;
drop function if exists public.host_group_member_scores(uuid, uuid);
drop function if exists private.hgs_pi_member(uuid, uuid);
drop function if exists private.hgs_member_listing_fit(uuid, uuid, uuid);
notify pgrst, 'reload schema';
commit;
