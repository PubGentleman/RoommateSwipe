-- 19_groups_address_visibility.sql
-- STATUS: DRAFT v1. NOT APPLIED. Written Dec 2 2026 (ET). Needs review + explicit approval before apply. Applied name when approved: step8_19_groups_address_visibility.
-- WHY (Elon residual 2): public.groups.listing_address (street address copied from the listing by create_listing_inquiry_group, or typed by the creator) is
--   readable through the existing SELECT policy `groups_select_owner_member_open` by ANY signed-in user whenever the group has is_discoverable = true
--   (creators can flip that flag on their own group with the column UPDATE grant), and by anyone with a pending invite. Column grants are table-wide for
--   `authenticated`, so the address travels with every `select *` of a discoverable group.
-- WHAT THE CLIENT DOES WITH IT (checked Dec 2 2026): listing_address is read only for groups the viewer belongs to or hosts: messageService.getHostConversations
--   (host's own inquiry groups), messageService search embed `group:groups!group_id(...)` (groups of the caller's own messages), screens/renter/GroupsScreen +
--   screens/shared/MessagesScreen (my groups). No browse/discover screen reads it: the open-group browse list uses list_open_groups (draft 14), which does not return it.
--   So hiding address-bearing groups from OUTSIDERS needs no client change.
-- LIVE FACTS (read-only, Dec 2 2026): prod has 0 rows in public.groups today, so nothing is exposed right now; this closes the door before the first group is created.
--   is_discoverable defaults to false; listings.address itself is selectable by anon and authenticated for ACTIVE listings (policy listings_select_public_active),
--   so for an active listing the address on the group is not more secret than the listing. It matters (a) for free-text addresses a creator types into a
--   discoverable group and (b) once a listing is rented/paused/hidden (the listing row disappears, the group copy stays) and (c) for the product rule that the
--   address is shown after the host accepts (groups.address_revealed): see OPEN QUESTION below.
-- DESIGN (smallest possible): ONE restrictive SELECT policy, no column change, no function, no trigger, no client change.
--   A RESTRICTIVE policy is AND-ed with every existing permissive policy, so nothing existing is dropped or loosened. A group row that has a listing_address is
--   visible only to: its creator, its host (host_id), the assembling agent (created_by_agent), an ACTIVE member (public.is_group_member, already EXECUTE-granted
--   to authenticated), someone with a pending invite to it, or staff (private.is_staff, applied by draft 18). Groups without an address behave exactly as today
--   (discoverable groups stay browsable). service_role/postgres bypass RLS as before. Edge Functions that read groups with the service key are unaffected.
-- RISKS: (1) an address-bearing group that is discoverable disappears from `select * from groups` for outsiders (the intended effect). list_open_groups is a
--   SECURITY DEFINER RPC and still lists it by name/city (without the address); if that is not wanted, add `and g.listing_address is null` there (separate edit).
--   (2) per-row cost: the OR short-circuits on `listing_address is null` for ordinary groups; is_group_member is a single indexed lookup.
--   (3) group_members / group_messages of such a group stay governed by their own policies (members only for messages; draft 14 note for members).
-- OPEN QUESTION FOR ELON/PRODUCT: if the intended rule is "renter members do not see the street address until the host accepts" (address_revealed), this draft does
--   NOT do that: members, host and creator see it from creation. Doing it needs either a column revoke + an RPC that returns the address only when address_revealed,
--   or a view; both change the client (select * on groups is used widely). Note listings.address is public for active listings, so hiding it only on the group
--   would not hide it from someone who can find the listing. Decide the product rule first.
-- Does NOT change any data. Rollback: 19_groups_address_visibility.rollback.sql (drops the policy).

drop policy if exists groups_address_visibility on public.groups;
create policy groups_address_visibility on public.groups as restrictive for select to authenticated
  using (
    listing_address is null
    or created_by = (select auth.uid())
    or host_id = (select auth.uid())
    or created_by_agent = (select auth.uid())
    or public.is_group_member(id)
    or exists (select 1 from public.group_invites i
               where i.group_id = groups.id and i.invitee_id = (select auth.uid()) and i.status = 'pending')
    or (select private.is_staff((select auth.uid())))
  );
