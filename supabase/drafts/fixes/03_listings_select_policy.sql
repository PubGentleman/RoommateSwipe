-- DRAFT 03 - NOT APPLIED. Fixes (privacy): two SELECT policies on `listings` let ANYONE (even signed out) read
-- every listing row - inactive, paused, rented, auto-hidden ("Anyone can view active listings" USING true) - and any
-- signed-in user too ("Listings visible to authenticated users"). The first policy's name says "active" but it is `true`.
-- New rule: public browse keeps working for ACTIVE listings (the same filter the client uses in getListings:
-- is_active, not rented, not paused) and additionally not auto-hidden; everything else is visible only to people with
-- a real relationship to the listing: its host, its assigned agent, someone in a match/inquiry about it, someone who
-- saved it, or a member of a group targeting it.
-- Verified live: listings(host_id, assigned_agent_id, is_active, is_paused, is_rented, auto_hidden, ...),
--   matches.listing_id, saved_listings(user_id, listing_id TEXT), groups(listing_id, target_listing_id), group_members(group_id, user_id).
-- NOT changed here (residual, listed in README): active rows still expose address/unit_number/mls_number to the public,
-- because the client reads listings with select('*') and a column revoke would break signed-out browse. Follow-up: move
-- unit_number/mls_number to a host-only table or view.
-- Additive + idempotent. Rollback: 03_listings_select_policy.rollback.sql

create or replace function public.can_view_listing_row(p_listing uuid)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select auth.uid() is not null and (
    exists (select 1 from public.listings l where l.id = p_listing and (l.host_id = auth.uid() or l.assigned_agent_id = auth.uid()))
    or exists (select 1 from public.matches m where m.listing_id = p_listing and auth.uid() in (m.user_id_1, m.user_id_2))
    or exists (select 1 from public.saved_listings s where s.user_id = auth.uid() and s.listing_id = p_listing::text)
    or exists (
      select 1 from public.group_members gm join public.groups g on g.id = gm.group_id
      where gm.user_id = auth.uid() and (g.listing_id = p_listing or g.target_listing_id = p_listing)
    )
  );
$$;
revoke all on function public.can_view_listing_row(uuid) from public, anon;
grant execute on function public.can_view_listing_row(uuid) to authenticated;

-- v2 (Dec 2, 2026): v1 used ONE policy `to anon, authenticated` that called can_view_listing_row(); anon has no EXECUTE on it, and
-- Postgres checks that permission when the policy is planned, so signed-out Explore returned 401 (v1 was applied and rolled back within
-- about a minute, see fixes/applied/step3-03-before.md). v2 splits it: a public policy with NO function call (anon + authenticated), and a
-- related-rows policy for authenticated only (the function is executable only by authenticated). Permissive policies are OR-ed.
drop policy if exists "Anyone can view active listings" on public.listings;
drop policy if exists "Listings visible to authenticated users" on public.listings;
drop policy if exists "listings_select_public_active_or_related" on public.listings;
drop policy if exists "listings_select_public_active" on public.listings;
drop policy if exists "listings_select_related_authenticated" on public.listings;
create policy "listings_select_public_active" on public.listings
  for select to anon, authenticated
  using (coalesce(is_active, false) and not coalesce(is_rented, false) and not coalesce(is_paused, false) and not coalesce(auto_hidden, false));
create policy "listings_select_related_authenticated" on public.listings
  for select to authenticated
  using (public.can_view_listing_row(id));
