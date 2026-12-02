-- Follow-ups to groups_beta_core:
--  * groups.listing_id had no foreign key, so embeds like listing:listings(...) failed. groups is empty; add the FK.
--  * group_invites: only active members may invite (previously anyone could insert an invite for any group).
--  * invitees can see the group they were invited to (needed to show the invite).
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'groups_listing_id_fkey' and conrelid = 'public.groups'::regclass) then
    alter table public.groups add constraint groups_listing_id_fkey foreign key (listing_id) references public.listings(id) on delete set null;
  end if;
end $$;

drop policy if exists "Users can create invites" on public.group_invites;
create policy group_invites_insert_by_member on public.group_invites for insert to authenticated
  with check (inviter_id = (select auth.uid()) and public.is_group_member(group_id));

drop policy if exists groups_select_owner_member_open on public.groups;
create policy groups_select_owner_member_open on public.groups for select to authenticated
  using (created_by = (select auth.uid())
         or public.is_group_member(id)
         or coalesce(is_discoverable, false)
         or host_id = (select auth.uid())
         or created_by_agent = (select auth.uid())
         or exists (select 1 from public.group_invites i
                    where i.group_id = groups.id and i.invitee_id = (select auth.uid()) and i.status = 'pending'));
