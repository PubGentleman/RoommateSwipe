-- CTO-223: recognize stored attested live-in rooms in the host gender visibility gate.
-- Requires 20261229190000_shared_living_gender_pref.sql.
-- Does not convert or update existing listing data.
BEGIN;
SET LOCAL lock_timeout = '5s';

-- host_type must be explicit individual or live_in_host.
-- At least one active listing is required, and ALL active listings must qualify.
-- Qualifying listings: an attested room_in_host_home, or a stored room where the host
-- lives in the home and has attested to it. Shared rooms are stored as listing_type 'room'.
CREATE OR REPLACE FUNCTION private.host_can_see_gender(host_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with active_listings as (
    select l.listing_type, l.live_in_attested, l.host_lives_in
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
        where not coalesce(
          (a.listing_type is not distinct from 'room_in_host_home'
             and a.live_in_attested is true)
          or
          (a.listing_type is not distinct from 'room'
             and a.host_lives_in is true
             and a.live_in_attested is true),
          false)
     );
$function$;

REVOKE ALL ON FUNCTION private.host_can_see_gender(uuid) FROM PUBLIC, anon, authenticated;
COMMIT;
