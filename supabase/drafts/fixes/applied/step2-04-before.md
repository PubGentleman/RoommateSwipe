# Step 2 / draft 04 BEFORE (RPCs, vote policies, commute column), Wed Dec 2, 2026 ET. Authorized pt263u.
Live before (read-only): functions consume_daily_action, sync_shortlist_vote_count, increment_vote_count, record_listing_view, license_is_active DO NOT exist (track_listing_view(uuid,uuid), is_shortlist_item_member(uuid), get_my_profile() exist). profiles.commute_address absent.
group_shortlist_votes policies (8): member-scoped group_shortlist_votes_{select,insert,update,delete} (use is_shortlist_item_member) PLUS 4 permissive duplicates: "Group members can view votes" (SELECT true), "Users can insert/update/delete own votes" (auth.uid()=user_id). Rows: votes 0, group_shortlist 0, daily_action_counters 0, listing_views 0. listing_views has UNIQUE(listing_id, viewer_id); daily_action_counters PK(user_id, day, kind), kind check claims/outreach. Draft fits.
The only non-additive part: dropping the 4 permissive duplicate vote policies (no vote rows exist; members keep full access through the scoped policies).
## Exact rollback (= 04_..._rollback.sql)
```sql
drop function if exists public.record_listing_view(uuid, uuid);
drop function if exists public.increment_vote_count(uuid, integer);
drop trigger if exists trg_sync_shortlist_vote_count on public.group_shortlist_votes;
drop function if exists public.sync_shortlist_vote_count();
drop function if exists public.consume_daily_action(text);
create policy "Users can delete own votes" on public.group_shortlist_votes for delete to public using (auth.uid() = user_id);
create policy "Users can insert own votes" on public.group_shortlist_votes for insert to public with check (auth.uid() = user_id);
create policy "Group members can view votes" on public.group_shortlist_votes for select to public using (true);
create policy "Users can update own votes" on public.group_shortlist_votes for update to public using (auth.uid() = user_id);
-- profiles.commute_address column kept on rollback (empty now; `alter table public.profiles drop column commute_address;` removes it)
```
