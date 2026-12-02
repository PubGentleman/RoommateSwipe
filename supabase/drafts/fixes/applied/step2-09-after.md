# Step 2 / draft 09 AFTER: APPLIED as migration `step2_09_group_join_and_host_rpcs`
- approve_group_join_request(uuid), decline_group_join_request(uuid), reassign_group_host(uuid,uuid,uuid): SECURITY DEFINER, search_path='', anon EXECUTE false, authenticated true.
- Always-aborted test: anon = permission denied; a signed-in user calling with random ids gets 'Request not found' / 'Group not found' (functions run, authorization path reached). groups / group_join_requests / group_members still 0 rows, counts 395/393/241/393 unchanged.
- Unverified: the full approve/decline/reassign flows with real groups (no group exists yet; needs two accounts, a host group and the new web build).
