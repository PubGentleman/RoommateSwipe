# Step 3 / draft 03 BEFORE (listings SELECT policy), Wed Dec 2, 2026 ET. Authorized pt264u ("go"). Only draft 03.

## Live state (read-only)
- listings: 1 row total; 1 active and public-browsable (is_active, not rented, not paused, not auto_hidden); 0 hidden/inactive. RLS on, not forced. anon has table SELECT.
- Policies: SELECT "Anyone can view active listings" (roles public, USING true) and "Listings visible to authenticated users" (USING auth.role()='authenticated') => every row readable by anyone, including inactive/paused/rented/auto-hidden ones. Write policies (host_id = auth.uid()) unchanged by the draft.
- can_view_listing_row() does not exist. Every table/column the draft uses exists (listings.host_id/assigned_agent_id/is_active/is_paused/is_rented/auto_hidden, matches.listing_id, saved_listings.listing_id TEXT, groups.listing_id/target_listing_id, group_members).
- Other tables whose policies subquery listings (8): listing_views, property_reviews, listing_demand, listing_events, group_listing_matches, boost_impressions, listing_fill_pipeline, existing_roommates. ALL are `listings.host_id = auth.uid()`, so hosts still see their own rows under the new policy. No view reads listings with owner rights; no SECURITY INVOKER function depends on listings visibility beyond that.
- Baseline counts: auth.users 395, users 393, profiles 241, subscriptions 393, listings 1.

## Signed-out REST, BEFORE (public anon key from the production bundle; key not printed)
- Explore query as the client sends it (`select=*&is_active=eq.true&is_rented=eq.false&is_paused=eq.false&order=created_at.desc&limit=21`): HTTP 200, 1 row, 62 columns including address (present), zip_code, host_id, auto_hidden; unit_number and mls_number exist as columns but are null on this row; coordinates null.
- Unfiltered `select=id,is_active,...`: HTTP 200, same single row (anon could read ALL rows, hidden ones too, if any existed).
- Detail by id: HTTP 200.
- conversations view: HTTP 401 permission denied (step 1 still in place).

## How the repo / production build reads listings
- Explore (services/listingService.getListings, used by WebExploreScreen/ExploreScreen): `.from('listings').select('*').eq('is_active',true).eq('is_rented',false).eq('is_paused',false)` + optional city/rent/bedroom filters. The LIVE production bundle (index-e3e9d76b...js) contains exactly this query, so the live Explore data call = the REST call above.
- Detail (getListing): `select('*').eq('id', id).single()`: works for active listings; an inactive one would now 404 for outsiders (intended).
- Host reads: `.eq('host_id', userId)` (host_id = auth.uid() => allowed). Company listings screen same. Agent assigned listing: allowed via assigned_agent_id.
- Edge functions use the service role (unaffected).
- The draft's active filter is a superset-compatible match of the client filter (coalesce handles NULLs, adds `not auto_hidden`).
- Not changed (needs a client change, so NOT done here): address/unit_number/mls_number/host_id are still returned to signed-out users on ACTIVE rows because the client reads select('*'); a column revoke or a view would break signed-out Explore. Follow-up must ship with a web build that selects explicit public columns.
- Residual: reviewService title lookups (property reviews of RENTED/inactive listings) will return no title for people with no match/saved/group link to that listing.

## Exact rollback (= 03_listings_select_policy.rollback.sql)
```sql
drop policy if exists "listings_select_public_active_or_related" on public.listings;
create policy "Anyone can view active listings" on public.listings for select to public using (true);
create policy "Listings visible to authenticated users" on public.listings for select to public using (auth.role() = 'authenticated'::text);
drop function if exists public.can_view_listing_row(uuid);
```

## INCIDENT during step 3 (first attempt, draft 03 v1) - rolled back
- Applied v1 as `step3_03_listings_visibility`. Immediate signed-out check: every `/rest/v1/listings` request returned HTTP 401 `permission denied for function can_view_listing_row` (the single policy was `to anon, authenticated` and called a function anon cannot execute; Postgres checks EXECUTE at plan time even when the first OR branch is true). Signed-out Explore was broken for roughly a minute.
- Rolled back at once with migration `step3_03_listings_visibility_rollback` (the exact rollback above). Re-checked: Explore REST = HTTP 200, 1 row, byte-identical to the BEFORE capture.
- Fix (no client change needed): draft v2 splits the policy: `listings_select_public_active` (anon + authenticated, no function call) and `listings_select_related_authenticated` (authenticated only, uses the function). v1 kept as `applied/03_listings_select_policy.v1-rolled-back.sql`.
- v2 was tested BEFORE applying inside an always-aborting transaction (DDL + a transient is_active=false update, all rolled back): active listing: anon sees 1, unrelated signed-in user sees 1; after making it inactive: anon 0, unrelated user 0, owner 1, owner getMyListings 1.
- v2 exact rollback = fixes/03_listings_select_policy.rollback.sql (same SQL as the rollback block above, plus drops of both v2 policies).
