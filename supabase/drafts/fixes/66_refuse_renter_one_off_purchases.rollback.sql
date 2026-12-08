-- Rollback for draft 66. Drops the grant-guard trigger (only if public.message_pack_balances exists) and the guard function.
-- Works both when the table exists and when it is missing (production, Dec 7 2026: missing).
-- Does not re-grant INSERT/UPDATE on message_pack_balances to authenticated
-- (00650 had a SELECT-only policy and no insert policy).
DO $d66$
BEGIN
  IF to_regclass('public.message_pack_balances') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_guard_renter_one_off_grants ON public.message_pack_balances;
  END IF;
END
$d66$;
DROP FUNCTION IF EXISTS public.guard_renter_one_off_grants();
DO $d66$
BEGIN
  IF to_regclass('public.message_pack_balances') IS NOT NULL THEN
    GRANT SELECT ON TABLE public.message_pack_balances TO authenticated;
  END IF;
END
$d66$;
