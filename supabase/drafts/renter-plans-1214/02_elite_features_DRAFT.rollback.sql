-- Rollback for 02_elite_features_DRAFT.sql (DRAFT, not applied). Run BEFORE 01's rollback.
begin;
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'grant-elite-monthly-boosts';
  end if;
end $$;
drop trigger if exists renter_paywall_receipts on public.messages;
drop function if exists private.renter_paywall_read_receipts();
drop function if exists public.my_direct_unread_counts(uuid[]);
drop table if exists public.direct_chat_reads;
drop policy if exists renter_paywall_hide_likes on public.interest_cards;
drop function if exists public.my_hidden_like_count(), private.my_likes_visible();
-- undo: put the original back exactly (same body, same name, same grants as before: authenticated + service_role)
do $$
begin
  if to_regprocedure('private.undo_last_swipe_base()') is not null then
    drop function if exists public.undo_last_swipe();
    alter function private.undo_last_swipe_base() rename to undo_last_swipe;
    alter function private.undo_last_swipe() set schema public;
  end if;
end $$;
revoke all on function public.undo_last_swipe() from public, anon;
grant execute on function public.undo_last_swipe() to authenticated;
drop function if exists public.claim_my_elite_boost(), public.get_my_elite_boost(), private.grant_elite_monthly_boosts();
drop table if exists public.renter_elite_boost_grants;
drop function if exists public.roommate_priority_ids(uuid[]), private.ny_month_start(timestamptz);
drop function if exists private.assert_renter_elite(uuid, text), private.renter_elite_ok(uuid);
commit;
-- Note: free boosts already claimed stay in public.boosts / profile_boost_purchases (key 'elite_monthly:...'), like any boost.
-- Messages whose receipts were held back keep read = false; the readers' positions in direct_chat_reads are dropped above,
-- so after a rollback those messages count as unread again for their readers until they open the chat.
