# Step 4 / draft 06 AFTER, Wed Dec 2, 2026 ET. Migration `step4_06_match_trigger` (draft 06 v2) applied to production. Authorized pt267u.
Result: APPLIED, no rollback needed.

## Live catalog
- matches INSERT policy "Users can create matches": roles authenticated; participant (user_id_1 or user_id_2, via (select auth.uid())), user_id_1 <> user_id_2, match_type IN (cold, support).
- matches_match_type_check: mutual, super_interest, cold, support.
- interest_cards triggers: on_interest_card_created (AFTER INSERT only, enabled) and trg_interest_cards_guard_update (BEFORE UPDATE, enabled).
- check_mutual_match(): SECURITY DEFINER, search_path=public, ACL still postgres + service_role only (no anon / authenticated EXECUTE). interest_cards_guard_update(): INVOKER, search_path=public, default ACL (harmless: trigger function returning trigger can't be called directly).
- pg_net request queue 0; no function in the migration references net.http_post.

## Live test suite (same 33 checks as the in-transaction run, now against the real policies, always-aborting transaction): 33/33 PASS
Forged mutual / super_interest match denied; cold (both positions) and support work; third-party / self / anon denied; reciprocal likes in both UUID orders -> 1 match (least,greatest) + 2 notifications, as role authenticated without EXECUTE on check_mutual_match; pre-existing cold thread upgraded without duplicate; forge-flip of interest_cards.action denied; status-only update works; service role may update; N1 no pg_net request queued. M11 documents the (B,A) duplicate gap (still allowed, reported).

## HTTP checks with the public anon key (never printed)
- GET matches [] 200; interest_cards [] 200; messages [] 200; notifications [] 200
- POST matches (forged mutual, anon) -> 401, RLS violation 42501
- GET listings active -> 1 row, 200 (Explore public)
- GET conversations -> 401 (still closed)

## Counts unchanged
auth.users 395, users 393, profiles 241, subscriptions 393, listings 1; matches 0, interest_cards 173, notifications 108, messages 0.

## Advisors
Performance identical to before. Security identical except function_search_path_mutable WARN 11 -> 10 (check_mutual_match now pins search_path). No new findings.
