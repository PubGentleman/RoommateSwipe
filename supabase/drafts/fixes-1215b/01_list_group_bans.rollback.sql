-- Rollback fixes-1215b 01 (the web "Removed members" list then shows nothing; remove/unban keep working).
drop function if exists public.list_group_bans(uuid);
