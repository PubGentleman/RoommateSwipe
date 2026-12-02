# Step 4 / draft 02 AFTER: APPLIED as migration `step4_02_chat_rls` (no rollback needed). Authorized pt266u.

## Live now
- messages: INSERT "Match participants can send messages" is now `to authenticated`, WITH CHECK sender_id = auth.uid() AND can_send_in_match(match_id) (participant of the match and not blocked by the other person). Trigger trg_messages_guard_update (BEFORE UPDATE): match_id / sender_id / created_at immutable; a non-sender may change only read state and response metadata. SELECT, UPDATE (participants) and DELETE (sender) policies unchanged.
- group_messages: new UPDATE policy "Group members can update group messages" (authenticated, members) + trigger trg_group_messages_guard_update (immutable ids/time; non-sender may only add their own id to read_by; only the sender or a group admin may change content / deleted_at).
- can_send_in_match(uuid): SECURITY DEFINER, anon EXECUTE false, authenticated true. Guard functions are SECURITY INVOKER and return early for service role (auth.uid() NULL).

## Verification
| Check | Result |
|---|---|
| 42-check role matrix against the LIVE policies, in an always-aborting transaction with transient fixtures (anon, participant, outsider, blocked sender, group member / non-member / admin, service_role) | **42 / 42 pass** (baseline before the change: 33 pass, 9 fail = the holes) |
| Anon over HTTP (public anon key from the production bundle, not printed): GET messages, GET group_messages | HTTP 200, `[]` |
| Anon POST /messages | HTTP 401, "new row violates row-level security policy" (plain RLS denial, no permission-denied-for-function error) |
| Step 1 and 3 still intact over HTTP | listings (active) HTTP 200 with the row; conversations HTTP 401 |
| Fixtures persisted? | no: matches / messages / group_messages / groups / group_members / blocked_users all 0 afterwards |
| Counts auth.users / users / profiles / subscriptions / listings | 395 / 393 / 241 / 393 / 1 (unchanged) |
| Advisors security | identical except authenticated-executable SECURITY DEFINER functions 52 -> 53 (the new helper, intended). Performance identical. |

## Legitimate client paths (checked in the matrix, shapes copied from the repo)
Send as self (incl. reply), unread-count query, Messages list matches query, mark-read, metadata merge, edit and soft-delete own, hard delete own, group send / mark read / edit / delete own / admin delete, service-role system messages. All pass. Untouched: SELECT policies, so the Messages list and unread counts read exactly as before.

## Unverified
- A real signed-in two-account conversation in the app (only simulated claims and transient fixtures).
- Support chat (`supportChatService` inserts with sender_id = the support user) already fails before and after; needs draft 06 plus a server path.
- Cold messages / listing-inquiry messages need the new client build (Fix 05) and draft 06 to create the match first.
- Host / agent response-time metadata columns (`last_renter_message_at`, `response_status`) are allowed for participants but their writers are not exercised.
