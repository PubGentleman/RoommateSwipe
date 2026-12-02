# Step 2 / draft 09 BEFORE (group join + host RPCs), Wed Dec 2, 2026 ET. Authorized pt263u.
Live before (read-only): approve_group_join_request, decline_group_join_request, reassign_group_host do not exist. Every column/constraint the draft uses exists (group_join_requests.agent_group_id/requester_id/status/decided_by/decided_at, groups.host_id/created_by_agent/max_members/is_discoverable, group_members.role/status/is_host/joined_at with UNIQUE(group_id,user_id), listings.assigned_agent_id, is_group_admin(uuid)); status/role values the draft writes ('approved','declined','member','active') satisfy the check constraints. group_join_requests / groups / group_members / team_members all 0 rows; no triggers on group_members. New functions only, nothing calls them until the new client build. Authorization inside each: host, creating agent, or group admin (reassign: host or active company admin of both users).
## Exact rollback
```sql
drop function if exists public.reassign_group_host(uuid, uuid, uuid);
drop function if exists public.decline_group_join_request(uuid);
drop function if exists public.approve_group_join_request(uuid);
```
