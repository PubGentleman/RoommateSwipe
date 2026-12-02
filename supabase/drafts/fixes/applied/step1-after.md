# Step 1 AFTER: public.conversations (applied Wed Dec 2, 2026 ~2:00 AM ET, authorized by Errol pt261u)
Applied via user-Supabase `apply_migration`, name `step1_conversations_view_security`, project lnjupgvvsbdooomvdjho. Only Block 1 of 12_linter_fixes.sql. No other drafts, functions, web deploy or dashboard settings. Rollback NOT needed/applied (see step1-before.md for the exact rollback SQL).

## Verification
| Check | Result |
|---|---|
| view reloptions | `security_invoker=true` (was none) |
| ACL | `{postgres=arwdDxtm, authenticated=rm, service_role=arwdDxtm}` (anon entry gone; authenticated now SELECT only) |
| anon SELECT privilege | false (`has_table_privilege`) |
| anon actual SELECT (`SET LOCAL ROLE anon` inside a DO block that always aborts, nothing persisted) | **permission denied** |
| authenticated SELECT privilege / INSERT privilege | true / false |
| authenticated real query (role authenticated + jwt sub of one existing user, always-aborting block) | SELECT allowed, no permission error on the underlying tables; 0 rows visible (there are 0 matched rows in the DB) |
| counts auth.users / public.users / profiles / subscriptions | 395 / 393 / 241 / 393 (unchanged) |
| get_advisors security | `security_definer_view` findings 3 -> 2; `public.conversations` no longer listed. Remaining: `public_background_badges`, `listing_view_stats` (both have no anon SELECT; left alone) |

## Unverified
- Per-user filtering of real conversation rows could not be exercised: the DB has 0 `status='matched'` rows and I wrote nothing. By construction `security_invoker=true` makes the view run as the caller, so the existing RLS on `matches` (own rows only) and `messages` (participants only) apply, but this is reasoned, not observed with data.
- The app has no working reader of this view (the only call, `groupService.ts:600`, selects a non-existent `participant_ids` column and already falls back to `[]`), so no signed-in screen should change.
- Not tested over HTTP with the public anon key (the role-level test above covers the same grant).
- Authenticated also keeps the PG17 `MAINTAIN` bit (`m` in ACL), as before; harmless on a view, left as is.
