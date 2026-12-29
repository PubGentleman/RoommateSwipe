-- Rollback for 20261229233000_host_gender_gate_live_in_fix.sql
-- Restores private.host_can_see_gender from 20261229190000_shared_living_gender_pref.sql.
-- Run this before rolling back phase 1.
BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION private.host_can_see_gender(host_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with active_listings as (
    select l.listing_type, l.live_in_attested
      from public.listings l
     where l.host_id = $1
       and coalesce(l.is_active, false)
       and not coalesce(l.is_paused, false)
       and not coalesce(l.is_rented, false)
       and not coalesce(l.is_archived, false)
  )
  select exists (
       select 1 from public.users u
        where u.id = $1
          and u.host_type in ('individual', 'live_in_host')
     )
     and exists (select 1 from active_listings)
     and not exists (
       select 1 from active_listings a
        where not (a.listing_type is not distinct from 'room_in_host_home'
                   and a.live_in_attested is true)
     );
$function$;

REVOKE ALL ON FUNCTION private.host_can_see_gender(uuid) FROM PUBLIC, anon, authenticated;
COMMIT;
