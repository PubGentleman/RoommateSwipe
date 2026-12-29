-- Rollback for 20261229180000_host_group_scores.sql
-- Drops only objects created by that migration. No data is touched.
-- The client treats a missing RPC as "no badge", so the web app keeps working after rollback.
begin;
drop function if exists public.host_group_scores(uuid);
drop function if exists private.hgs_guard(uuid);
drop function if exists private.hgs_pi_group(uuid, uuid);
drop function if exists private.hgs_listing_fit(uuid, uuid);
drop function if exists private.hgs_pi_pair(jsonb, jsonb);
drop function if exists private.hgs_violates(text, jsonb);
drop function if exists private.hgs_quiz_sim(text, text, text);
drop function if exists private.hgs_habit_sim(text, text, text);
drop function if exists private.hgs_lifestyle(uuid);
drop function if exists private.hgs_answered_count(public.profiles);
drop function if exists private.hgs_is_live_in(boolean, text, text);
drop function if exists private.hgs_tag(text[], text);
notify pgrst, 'reload schema';
commit;
