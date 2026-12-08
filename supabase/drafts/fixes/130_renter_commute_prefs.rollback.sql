-- Rollback for draft 130: remove the private commute table and its two RPCs. Nothing else depends on them
-- (the app treats a missing table/RPC as "no commute set" and keeps working). Data in renter_commute_prefs is lost, by design.
DROP FUNCTION IF EXISTS public.group_commute_overlap(uuid);
DROP FUNCTION IF EXISTS public.roommate_commute_overlap(uuid[]);
DROP TRIGGER IF EXISTS renter_commute_prefs_touch ON public.renter_commute_prefs;
DROP FUNCTION IF EXISTS public.touch_renter_commute_prefs();
DROP TABLE IF EXISTS public.renter_commute_prefs;
