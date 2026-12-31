-- DRAFT ONLY. Do not apply without approval.
-- Optional: the client now uses ON CONFLICT DO NOTHING for adding these items and DELETE for removing them.
-- These UPDATE policies mirror the existing INSERT policies exactly.
-- Shortlist INSERT rules allow any joined member or the group lead, not only the original adder.

create policy "message_reactions_update_matching_insert" on public.message_reactions
  for update to public
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "group_listing_likes_update_matching_insert" on public.group_listing_likes
  for update to public
  using ((user_id = auth.uid()) AND (group_id IN ( SELECT preformed_group_members.preformed_group_id
   FROM preformed_group_members
  WHERE ((preformed_group_members.user_id = auth.uid()) AND (preformed_group_members.status = 'joined'::text)))))
  with check ((user_id = auth.uid()) AND (group_id IN ( SELECT preformed_group_members.preformed_group_id
   FROM preformed_group_members
  WHERE ((preformed_group_members.user_id = auth.uid()) AND (preformed_group_members.status = 'joined'::text)))));

create policy "group_shortlist_update_matching_insert" on public.group_shortlist
  for update to public
  using ((auth.uid() IN ( SELECT pgm.user_id
   FROM preformed_group_members pgm
  WHERE ((pgm.preformed_group_id = group_shortlist.preformed_group_id) AND (pgm.status = 'joined'::text)))) OR (auth.uid() IN ( SELECT preformed_groups.group_lead_id
   FROM preformed_groups
  WHERE (preformed_groups.id = group_shortlist.preformed_group_id))))
  with check ((auth.uid() IN ( SELECT pgm.user_id
   FROM preformed_group_members pgm
  WHERE ((pgm.preformed_group_id = group_shortlist.preformed_group_id) AND (pgm.status = 'joined'::text)))) OR (auth.uid() IN ( SELECT preformed_groups.group_lead_id
   FROM preformed_groups
  WHERE (preformed_groups.id = group_shortlist.preformed_group_id))));
