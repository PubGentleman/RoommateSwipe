-- ROLLBACK for 04 (drops the new objects; the dropped duplicate vote policies are re-created in their old, permissive form).
drop function if exists public.record_listing_view(uuid, uuid);
drop function if exists public.increment_vote_count(uuid, integer);
drop trigger if exists trg_sync_shortlist_vote_count on public.group_shortlist_votes;
drop function if exists public.sync_shortlist_vote_count();
drop function if exists public.consume_daily_action(text);
-- profiles.commute_address is kept (dropping it would destroy user-entered data). To remove: alter table public.profiles drop column commute_address;
create policy "Users can delete own votes" on public.group_shortlist_votes for delete to public using (auth.uid() = user_id);
create policy "Users can insert own votes" on public.group_shortlist_votes for insert to public with check (auth.uid() = user_id);
create policy "Group members can view votes" on public.group_shortlist_votes for select to public using (true);
create policy "Users can update own votes" on public.group_shortlist_votes for update to public using (auth.uid() = user_id);
