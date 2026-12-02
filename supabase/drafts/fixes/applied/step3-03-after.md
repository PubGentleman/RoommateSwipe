# Step 3 / draft 03 AFTER: APPLIED (v2) as migration `step3_03b_listings_visibility_split_policies`, after one rolled-back attempt
Authorized pt264u. Migration history: step3_03_listings_visibility (v1, applied, BROKE signed-out Explore with 401) -> step3_03_listings_visibility_rollback (rolled back at once, Explore restored byte-identical) -> step3_03b_listings_visibility_split_policies (v2, current). Details of the incident are at the end of step3-03-before.md.

## Live now
- Policies on listings (SELECT): `listings_select_public_active` (anon + authenticated: is_active, not rented, not paused, not auto_hidden; no function call) and `listings_select_related_authenticated` (authenticated only: can_view_listing_row(id) = host, assigned agent, match on the listing, saved it, or member of a group targeting it). The two old permissive USING(true) policies are gone. Write policies untouched.
- can_view_listing_row(uuid): SECURITY DEFINER, search_path=public, anon EXECUTE false, authenticated true.

## Verification
| Check | Result |
|---|---|
| Signed-out Explore REST (exact client query, public anon key from the bundle, key not printed) | HTTP 200, 1 row, JSON byte-identical to the BEFORE capture (same 62 columns) |
| Signed-out detail by id / unfiltered list | HTTP 200 for the active listing |
| Signed-out call of the helper RPC | 401 permission denied (as intended) |
| conversations view (step 1) | still 401 for anon |
| Aborting-transaction tests (v2, before applying): listing active -> anon 1, unrelated signed-in user 1; listing made inactive (transient) -> anon 0, unrelated user 0, owner 1, owner getMyListings 1 | as intended |
| Live listing row | unchanged (1 row, still active) |
| Counts auth.users / users / profiles / subscriptions / listings | 395 / 393 / 241 / 393 / 1 (unchanged) |
| Advisors security | identical except authenticated-executable SECURITY DEFINER functions 51 -> 52 (the new helper, intended). Performance identical. |

## What this does NOT do (needs the web deploy)
Address, zip_code, host_id (and unit_number / mls_number when set) are still returned to signed-out users on ACTIVE listings because the client reads `select('*')`. Hiding them needs a client change (explicit public columns or a public view) and so must ship with the web build. Currently unit_number and mls_number are null on the only listing.

## Unverified
- A real signed-in host/agent/renter session in the app (only simulated claims in aborted transactions).
- Matched-user, saved-listing and group-member visibility paths (the function branches) were reasoned from the code, not exercised: there are no matches, saved listings or groups in the database.
- Residual: review/prompt title lookups for rented or inactive listings now return nothing for people with no link to the listing.
