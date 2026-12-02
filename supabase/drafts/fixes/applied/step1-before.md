# Step 1 BEFORE state: public.conversations (read-only capture, Wed Dec 2, 2026 ~1:57 AM ET)
Project lnjupgvvsbdooomvdjho (Roommate), PostgreSQL 17.6. Authorized by Errol (pt261u "ok then"): Block 1 of 12_linter_fixes.sql ONLY.

## View
- owner: postgres; reloptions: (none)  => runs with owner rights (security definer behavior), bypasses RLS on matches/messages
- definition:
```sql
SELECT id AS match_id, user_id_1, user_id_2, match_type, status, compatibility_score, created_at AS matched_at,
  (SELECT messages.content FROM messages WHERE messages.match_id = m.id ORDER BY messages.created_at DESC LIMIT 1) AS last_message,
  (SELECT messages.created_at FROM messages WHERE messages.match_id = m.id ORDER BY messages.created_at DESC LIMIT 1) AS last_message_at,
  (SELECT count(*) FROM messages WHERE messages.match_id = m.id AND messages.read = false) AS unread_count
FROM matches m WHERE status = 'matched';
```
- ACL: {postgres=arwdDxtm/postgres, anon=arwdDxtm/postgres, authenticated=arwdDxtm/postgres, service_role=arwdDxtm/postgres}
  - anon: SELECT INSERT UPDATE DELETE TRUNCATE REFERENCES TRIGGER; authenticated: same; service_role: same
- Underlying RLS (unchanged): matches SELECT "Users can view own matches" (auth.uid() in user_id_1/user_id_2); messages SELECT "Match participants can read messages" (participant of the match).
- matches rows with status='matched': 0 (so no real conversation text was exposed so far).
- Baseline counts: auth.users 395, public.users 393, profiles 241, subscriptions 393.

## App usage (repo grep, fix-features)
Only `services/groupService.ts:600` reads `.from('conversations').select('participant_ids')`; the view has no `participant_ids` column so that call already errors and the code falls back to `[]` (`if (!conversations?.length) return []`). Edge functions match-chat / ai-ask-about-profile query `conversations` with columns `user1_id/user2_id/id` that the view does not have (and they use service role). The Messages list reads `matches`/`messages` directly, not this view. Applying the fix cannot break a working path.

## SQL applied (migration step1_conversations_view_security)
```sql
alter view public.conversations set (security_invoker = true);
revoke all on public.conversations from anon;
revoke insert, update, delete, truncate, references, trigger on public.conversations from authenticated;
```
## Exact rollback (restores before state, including the write grants)
```sql
alter view public.conversations set (security_invoker = false);
grant select, insert, update, delete, truncate, references, trigger on public.conversations to anon;
grant select, insert, update, delete, truncate, references, trigger on public.conversations to authenticated;
```
(Note: this is the exact original ACL; the draft's rollback file only restored SELECT.)
