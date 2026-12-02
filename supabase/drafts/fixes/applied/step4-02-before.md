# Step 4 / draft 02 BEFORE (chat RLS), Wed Dec 2, 2026 ET. Authorized pt266u ("go"). Only draft 02.

## Live state (read-only)
- messages policies: INSERT "Match participants can send messages" (roles public, WITH CHECK auth.uid() = sender_id: NO match-membership check), SELECT "Match participants can read messages" (public, participant), UPDATE "Recipients can update messages (mark read)" (public, USING participant, no column limits), DELETE messages_delete_sender (sender_id = auth.uid()). RLS on, not forced. Only trigger: trg_update_last_seen (INVOKER; updates users.last_seen_at).
- group_messages policies: SELECT (members) and INSERT (members, sender = auth.uid()); NO UPDATE and NO DELETE policy; no triggers.
- Helpers: is_group_member(uuid) and is_group_admin(uuid): SECURITY DEFINER, search_path='', anon EXECUTE false, authenticated true. can_send_in_match, messages_guard_update, group_messages_guard_update do not exist. blocked_users(blocker_id, blocked_id) exists. Table owner postgres (bypasses RLS), so SECURITY DEFINER functions are never blocked.
- Columns used by the draft all exist (messages: match_id, sender_id, created_at, content, message_type, reply_to_id, edited_at, deleted_at, read, read_at, metadata; group_messages: group_id, sender_id, created_at, content, message_type, reply_to_id, edited_at, deleted_at, read_by uuid[]).
- Rows: matches 0, messages 0, group_messages 0, groups 0, group_members 0, blocked_users 0. Counts auth.users 395, users 393, profiles 241, subscriptions 393.
- No DB function, trigger, view or rule inserts or updates messages / group_messages (regex scan of all public/auth/storage/extensions function bodies; only the conversations view reads messages). Edge Functions use the service role (auth.uid() NULL, never restricted by the guards).

## Role/EXECUTE audit of the draft (the draft-03 lesson)
- New messages INSERT policy is `to authenticated` and calls can_send_in_match(): the draft grants EXECUTE to authenticated only, revokes from public/anon. Policies for role `authenticated` are the only ones that call it; anon is never evaluated against it (and is tested below: anon insert = plain RLS denial, not a permission error).
- New group_messages UPDATE policy is `to authenticated`, calls is_group_member(): authenticated has EXECUTE.
- Guard triggers are SECURITY INVOKER and call is_group_admin() (authenticated has EXECUTE); they return early for auth.uid() IS NULL (service role / SQL editor) before calling anything. EXECUTE on a trigger function is not checked at fire time anyway.
- can_send_in_match is SECURITY DEFINER and only reads matches and blocked_users (not messages), so there is no RLS recursion; is_group_member/is_group_admin already exist and are definer.

## Client paths checked (repo, web + native share services/messageService.ts, groupService.ts)
- Send: insert {match_id, sender_id: userId, content...} (sendMessage, reply, voice, cold message after the match is created): all as the participant. OK.
- Mark read: update {read:true, read_at} where match_id, sender_id <> me, read=false: allowed by the guard. Unread count / last message / Messages list: selects only (unchanged policies). Metadata merge: allowed for either participant. Edit / soft-delete: sender-only `.eq('sender_id', userId)`: allowed.
- Groups: send insert, edit/soft-delete own (+ `.eq('sender_id')`), admin delete (content + deleted_at; the guard allows group admins), mark read (read_by = old + own id; the guard allows adding only your own id). Previously all group updates silently affected 0 rows.
- Pre-existing, NOT a regression: supportChatService inserts support messages with sender_id = SUPPORT_USER_ID, which already fails today (auth.uid() = sender_id) and still fails. Fixing it needs draft 06 + a server path.
- No client change is required for any legitimate path.

## Tests in an always-aborting transaction (transient fixtures; roles anon / authenticated with simulated claims / service_role)
Scripts: fixes/applied/tests/step4_chat_rls_test_{live,with_draft}.sql (+ generator). 42 checks: anon, participant, outsider, blocked sender, group member / non-member / admin, service_role.
- BASELINE (current live policies): 33 pass, 9 fail. The failures are the holes the draft fixes: outsider can insert into someone else's match (C1), blocked user can still send (D1), non-sender can rewrite message content (B6) and sender_id (B11), and every group_messages UPDATE affects 0 rows (E5 mark read, E8, E9, E10 edit/delete, E13 was a test expectation typo).
- WITH DRAFT 02 SQL applied inside the transaction: 42 of 42 pass (after fixing one wrong expectation in my own test: E5 must add only the member's own id). No fixture persisted (all counts 0/395/393/241/393 re-read after).
- Advisors BEFORE saved (security + performance).

## Exact rollback (= 02_chat_rls_membership.rollback.sql)
```sql
drop trigger if exists trg_group_messages_guard_update on public.group_messages;
drop function if exists public.group_messages_guard_update();
drop policy if exists "Group members can update group messages" on public.group_messages;
drop trigger if exists trg_messages_guard_update on public.messages;
drop function if exists public.messages_guard_update();
drop policy if exists "Match participants can send messages" on public.messages;
create policy "Match participants can send messages" on public.messages for insert to public with check (auth.uid() = sender_id);
drop function if exists public.can_send_in_match(uuid);
```
(This recreates the pre-change INSERT policy exactly: roles public, WITH CHECK auth.uid() = sender_id.)
