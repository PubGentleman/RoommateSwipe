-- Rollback for 10: removes the two helper functions. (It cannot undo accounts a real purge run already deleted; keep dry-run on until retention is decided.)
drop function if exists public.purge_prepare_user(uuid);
drop function if exists public.accounts_due_for_purge(integer);
