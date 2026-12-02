-- Rollback for 09.
drop function if exists public.reassign_group_host(uuid, uuid, uuid);
drop function if exists public.decline_group_join_request(uuid);
drop function if exists public.approve_group_join_request(uuid);
