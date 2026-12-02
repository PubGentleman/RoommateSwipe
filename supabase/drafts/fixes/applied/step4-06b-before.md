# Step 4 / draft 06b BEFORE (unique pair index on matches), Wed Dec 2, 2026 ET. Authorized by Errol "Yes" (10:14 AM ET, relayed by parent).
## Live state (read-only)
- public.matches: 0 rows, 0 duplicate pairs (either order). Indexes: matches_pkey (id), matches_user_id_1_user_id_2_key UNIQUE (user_id_1, user_id_2) [ordered only], idx_matches_user1/user2/user_id_1/user_id_2/users/support/listing_id (non-unique). No pair-unique index.
- Counts: auth.users 395, users 393, profiles 241, subscriptions 393, usage_tracking 393, listings 1.
## Change
`fixes/06b_matches_pair_unique.sql`: `create unique index if not exists matches_pair_unique_idx on public.matches (least(user_id_1,user_id_2), greatest(user_id_1,user_id_2));` (no table lock concerns: table is empty).
## Test (aborting transaction, temporary fixtures; tests/step4_06b_*): full 33-check match suite with the index created inside the transaction: 33/33 PASS. M11 (client inserts (B,A) beside existing (A,B)) now rejected with 23505; same-order duplicate still rejected; cold/support inserts, reciprocal likes in both orders, the cold -> mutual upgrade without a duplicate, guard, notifications all still work.
## Behaviour note
The trigger reuses an existing pair in either order, so normal flows never collide. Only a true race (client inserts a (B,A) cold thread at the same instant the trigger inserts (A,B)) would make one of the two statements fail with 23505 instead of creating a duplicate; the failed statement is retried by the client.
## Exact rollback (fixes/06b_matches_pair_unique.rollback.sql)
```sql
drop index if exists public.matches_pair_unique_idx;
```
