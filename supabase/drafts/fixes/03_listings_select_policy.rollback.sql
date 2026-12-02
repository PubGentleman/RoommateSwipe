-- ROLLBACK for 03_listings_select_policy.sql v2 (restores the two original permissive policies; exact pre-change state).
drop policy if exists "listings_select_public_active" on public.listings;
drop policy if exists "listings_select_related_authenticated" on public.listings;
drop policy if exists "listings_select_public_active_or_related" on public.listings;
create policy "Anyone can view active listings" on public.listings for select to public using (true);
create policy "Listings visible to authenticated users" on public.listings for select to public using (auth.role() = 'authenticated'::text);
drop function if exists public.can_view_listing_row(uuid);
