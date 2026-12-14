-- Rollback for draft 96: drops the showing RPCs, trigger and table (open requests are lost; notifications already sent stay).
BEGIN;
DROP FUNCTION IF EXISTS public.list_host_showings();
DROP FUNCTION IF EXISTS public.list_group_showings(uuid);
DROP FUNCTION IF EXISTS public.cancel_group_showing(uuid);
DROP FUNCTION IF EXISTS public.respond_group_showing(uuid, timestamptz, text);
DROP FUNCTION IF EXISTS public.request_group_showing(uuid, uuid, timestamptz[], text);
DROP TABLE IF EXISTS public.group_showings;
DROP FUNCTION IF EXISTS private.group_showings_notify();
COMMIT;
