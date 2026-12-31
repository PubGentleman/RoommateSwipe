# Apply anon revokes (parts A and B)

Branch fix/anon-revoke-1230, worktree /workspace/cto244-anon-audit/wt, from origin/main @ 5282f7dda32053846047df64bd3182ee87ad9c12. Production lnjupgvvsbdooomvdjho. Elon's approval of A and B relayed by the parent.

- 12/30/2026, 21:04:26 ET Started. Worktree created. No database changes yet. schema_migrations will not be written; no db push or migration repair.

## A. Caller checks

- $(date '+%m/%d/%Y, %H:%M:%S ET') Grep of origin/main 5282f7dd and origin/release/1229-native-all a8b8aecf, including supabase/functions:
  - grant_super_message_pack_credits callers: supabase/functions/_shared/stripeEvents.ts:149 and supabase/functions/_shared/revenuecatEvents.ts:84, both on main and the native branch. Test fixture tests/fixtures/super_messages_existing.sql calls it locally.
  - stripe-webhook/index.ts:7 and revenuecat-webhook/index.ts:7 create the client with createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY) and pass that admin client into the shared handlers.
  - _super_message_weekly_allowance: no app or edge caller. Only the returned column name weekly_allowance appears in services/superMessageService.ts:94.
  - Dynamic rpc callers resolve to admin_* functions, search_places, count_places, roommate_priority_ids, get_my_elite_boost, claim_my_elite_boost, my_hidden_like_count, my_direct_unread_counts, my_renter_access. None is either target.
- pg_proc: only public.get_my_super_message_balance() and public.send_super_message(...) reference _super_message_weekly_allowance. Both are owned by postgres and SECURITY DEFINER. No function references grant_super_message_pack_credits. No views, cron jobs, policies, defaults or constraints reference either name.

## A. Credit-hole check (read-only)

- public.super_message_credit_balances has 2 rows, both pack_credits=0 and weekly_used=0, weekly_period_start 2026-12-28 00:00 ET.
  - 24feec82-3b8b-4ff1-bf38-bf8a88215e01, renter "Wren X.", test email on mail.grokbot.com, user created 2026-12-26 12:39 ET, balance updated 2026-12-29 19:51 ET.
  - dc27bcd4-52c1-4e6a-9abd-7e5779cbc5b7, host "Wade X.", test email on mail.grokbot.com, user created 2026-12-26 12:39 ET, balance updated 2026-12-29 20:28 ET.
- Ledger: 0 rows. super_messages: 0. Purchase tables boost_purchases, profile_boost_purchases, renter_addon_purchases, super_interest_purchases, top_up_purchases: 0 rows each.
- stripe_processed_events: 3 rows, all checkout.session.completed on 2026-04-23, none RevenueCat, none near the balance timestamps.
- Last 24h logs: no postgres_logs, postgrest_logs or edge_logs entry for /rest/v1/rpc/grant_super_message_pack_credits. pg_stat_statements only shows the original CREATE/GRANT/REVOKE DDL for that function (2 calls each), no runtime invocation.
- Conclusion: no pack credits exist, so no pack credits without a matching purchase. The two balance rows are zero-credit rows, consistent with get_my_super_message_balance creating a zero row. Balances were not changed.

## A. Baseline

messages 12, super_messages 0, balances 2 hash c64e43ce87937e64bdc77624a0a0fb01, ledger 0, notifications 124, users 421, auth.users 422, listing_interactions 0, listings 10, matches 4, schema_migrations 172. Charging OFF.

## A. Migration

- Saved ACLs before change, both functions: {postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}
- Migration supabase/migrations/20261230220000_revoke_super_credit_grant_public.sql contains only two REVOKE statements.
- Rollback restores the exact ACL strings by revoking service_role too and regranting anon, authenticated, service_role in that order.
- Dry run in BEGIN...ROLLBACK: after revoke both ACLs became {postgres=X/postgres,service_role=X/postgres}; rollback SQL restored both exact original strings. Nothing persisted.

## A. Apply and tests

- Applied the two REVOKEs with execute_sql. After: both {postgres=X/postgres,service_role=X/postgres}. anon false, authenticated false, service_role true. Owner postgres, SECURITY DEFINER.
- Calls as anon and authenticated to both functions: all four returned 42501 permission denied for function.
- service_role inside BEGIN...ROLLBACK on throwaway a2440000-0000-4000-8000-000000000001: grant returned ok true, pack_credits 3; allowance returned plan basic, role renter, weekly_allowance 0. Rolled back. Throwaway gone; balances still 2 with hash c64e43ce87937e64bdc77624a0a0fb01; ledger 0.
- Throwaway send_super_message: host a2440000-0000-4000-8000-000000000011, renter a2440000-0000-4000-8000-000000000012 with a save on auto_hidden listing a2440000-0000-4000-8000-000000000014. Result ok true, delivered, credit_source free_beta, credit_returned false. Host allowance read as owner: plan none, role host, weekly_allowance 0. Ledger unchanged. Other balances unchanged.
- Throwaways deleted. After A counts and hashes match baseline, including schema_migrations 172.

## B. Signed-out caller check

Grep of origin/main 5282f7dd and origin/release/1229-native-all a8b8aecf found the same call sites on both refs:
- _validate_super_message_note: comment only, constants/superMessageCopy.ts:132. Called internally by send_super_message.
- claim_pi_group: services/piAutoMatchService.ts:383, host screen screens/host/PiMatchedGroupsScreen.tsx:267.
- get_my_super_message_balance: services/superMessageService.ts:84, privacy screens and composer.
- increment_host_review_helpful: services/reviewService.ts:641, screens/shared/HostReviewsScreen.tsx:172.
- join_preformed_group_by_code: only services/preformedGroupService.ts:190, and that wrapper has no callers. Signed-out invite page screens/web/WebAcceptGroupInviteScreen.tsx:83 imports joinGroupByCode from services/groupService.ts, which calls join_group_by_code and returns early when signed out (WebAcceptGroupInviteScreen.tsx submit checks user.id).
- list_my_sent_super_messages and list_my_super_message_requests: services/superMessageService.ts:191 and :167; messages screens return when there is no user.
- pi_vote_on_replacement: services/piAutoMatchService.ts:197, screens/renter/PiReplacementVoteScreen.tsx:156.
- respond_super_message: services/superMessageService.ts:149.
- send_super_message: services/superMessageService.ts:116. Public listing Super button requires authUser.
- set_accept_super_messages: services/superMessageService.ts:161, privacy screens.
No signed-out call to any of the 11. None skipped.

## B. Migration and apply

- supabase/migrations/20261230221000_revoke_anon_member_functions.sql contains only REVOKE statements. PUBLIC is revoked only on increment_host_review_helpful, join_preformed_group_by_code and pi_vote_on_replacement, which had a PUBLIC grant.
- Dry run BEGIN...ROLLBACK: anon lost EXECUTE on all 11, authenticated kept it. Rollback restored all 11 ACL strings exactly, including entry order.
- Applied. After, all 11 ACLs are {postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}. anon false, authenticated true, service_role true.

## B. Tests (BEGIN...ROLLBACK, throwaway users)

anon calls: all 11 returned 42501 permission denied.

authenticated throwaway renter:
- _validate_super_message_note: executed
- claim_pi_group: P0001 Only hosts, agents, and companies can claim groups (permission passed; role check ran)
- get_my_super_message_balance: executed
- increment_host_review_helpful: executed
- join_preformed_group_by_code: executed
- list_my_sent_super_messages: executed
- list_my_super_message_requests: executed
- pi_vote_on_replacement: executed
- respond_super_message: executed
- send_super_message: 23503 foreign key, because the recipient id did not exist. Permission passed. Retested below.
- set_accept_super_messages: executed

authenticated throwaway host, rolled back:
- send_super_message to a renter with a save on an auto_hidden listing: ok true, delivered, credit_source free_beta.
- claim_pi_group as host: P0001 Plan does not support group claims. Please upgrade. Permission passed; plan check ran.

Throwaways after rollback: 0.

## Final counts

All match baseline: messages 12, super_messages 0, balances 2 hash c64e43ce87937e64bdc77624a0a0fb01, ledger 0, notifications 124, users 421, auth.users 422, listing_interactions 0, listings 10, schema_migrations 172. No rollback of A or B was needed.
