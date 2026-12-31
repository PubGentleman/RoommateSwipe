-- DRAFT rollback. Removes only the policies created by the corresponding draft.
drop policy if exists "message_reactions_update_matching_insert" on public.message_reactions;
drop policy if exists "group_listing_likes_update_matching_insert" on public.group_listing_likes;
drop policy if exists "group_shortlist_update_matching_insert" on public.group_shortlist;
