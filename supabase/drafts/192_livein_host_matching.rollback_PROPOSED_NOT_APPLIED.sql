-- Rollback for draft 192 (live-in host matching). PROPOSED, NOT APPLIED.
-- Turn LIVE_IN_HOST_MATCHING_ENABLED off (and ship that) BEFORE running this, so no client calls the dropped RPCs.
-- Learning rows already written to match_learning_signals stay (same shape as any other signal); delete them only if asked:
--   delete from public.match_learning_signals where ...   (not done here on purpose)
begin;
drop function if exists public.mark_my_host_about_you(boolean);
drop function if exists public.set_my_host_renter_search(text);
alter table public.profiles drop column if exists host_about_you_at;
alter table public.users drop constraint if exists users_host_renter_search_check;
alter table public.users drop column if exists host_renter_search;
commit;
