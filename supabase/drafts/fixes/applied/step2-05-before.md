# Step 2 / draft 05 BEFORE (team/agent schema alignment), Wed Dec 2, 2026 ET. Authorized pt263u.
Live before (read-only): team_members has no full_name (0 rows); agent_group_invites has 9 columns, none of the 7 snapshot columns (0 rows); notify_agent_group_invite() does not exist; NO triggers on notifications or agent_group_invites (so the new trigger only inserts an in-app notification row, nothing else; no push/webhook/pg_net path exists on notifications until draft 11, which is not applied). notifications 108 rows, columns match the trigger insert (user_id,type,title,body,data,read). Draft fits.
The trigger only fires when a row is inserted into agent_group_invites (0 rows now; the client insert fails today until these columns exist).
## Exact rollback
```sql
drop trigger if exists trg_notify_agent_group_invite on public.agent_group_invites;
drop function if exists public.notify_agent_group_invite();
-- columns kept (all empty now); to remove them:
-- alter table public.team_members drop column if exists full_name;
-- alter table public.agent_group_invites drop column if exists agent_name, drop column if exists listing_title, drop column if exists listing_rent, drop column if exists listing_bedrooms, drop column if exists listing_neighborhood, drop column if exists listing_available_date, drop column if exists group_members;
```
