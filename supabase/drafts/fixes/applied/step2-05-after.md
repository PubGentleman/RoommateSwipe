# Step 2 / draft 05 AFTER: APPLIED as migration `step2_05_team_agent_schema_alignment`
- team_members.full_name and 7 agent_group_invites snapshot columns exist (all tables 0 rows, no data written).
- Trigger trg_notify_agent_group_invite enabled on agent_group_invites; function not executable by anon/authenticated. It only inserts an in-app `notifications` row (no push; no trigger exists on notifications).
- Counts 395/393/241/393 unchanged; notifications still 108.
- Unverified: a real agent outreach insert (needs an agent login and writes a row).
