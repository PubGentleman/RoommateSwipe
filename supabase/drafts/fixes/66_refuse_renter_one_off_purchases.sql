-- UPDATE Dec 7 2026 (Errol 6:18 PM ET "go"): Super Interests are now ON and sold (draft 75: super_interest_balances, written
-- only by send_super_interest / add_super_interest_credits). This draft does NOT touch Super Interests: it only guards
-- message-pack credit increases. The 24hr (undo) pass and message credits stay OFF. Behaviour of this file is unchanged.
-- UPDATE Dec 7 2026 6:58 PM ET (option b): public.message_pack_balances does not exist in production. The grant/revoke and the
-- trigger on that table now run only when the table exists (to_regclass check). The guard function is always created (it only
-- references the table when it fires). When the table is missing this draft changes nothing else.
-- Draft 66: refuse renter one-off purchase grants at the database.
-- Covers message-pack credit *increases* for renter accounts (undo-pass / Super Interest
-- are client-local today; this closes the only DB path that can grant a paid renter chat pack).
-- Authenticated already has no INSERT policy; this also revokes write grants and adds a trigger.
-- Rollback: 66_refuse_renter_one_off_purchases.rollback.sql

DO $d66$
BEGIN
  IF to_regclass('public.message_pack_balances') IS NOT NULL THEN
    REVOKE ALL ON TABLE public.message_pack_balances FROM anon, authenticated;
    GRANT SELECT ON TABLE public.message_pack_balances TO authenticated;
  END IF;
END
$d66$;

CREATE OR REPLACE FUNCTION public.guard_renter_one_off_grants()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE acct text;
BEGIN
  SELECT CASE WHEN u.role = 'renter' THEN 'renter' ELSE 'other' END
    INTO acct
    FROM public.users u
    WHERE u.id = NEW.user_id;

  IF acct = 'renter' THEN
    IF TG_OP = 'INSERT' AND COALESCE(NEW.credits, 0) > 0 THEN
      RAISE EXCEPTION 'renter one-off purchases are not for sale yet' USING ERRCODE = '42501';
    END IF;
    IF TG_OP = 'UPDATE' AND COALESCE(NEW.credits, 0) > COALESCE(OLD.credits, 0) THEN
      RAISE EXCEPTION 'renter one-off purchases are not for sale yet' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;

DO $d66$
BEGIN
  IF to_regclass('public.message_pack_balances') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_guard_renter_one_off_grants ON public.message_pack_balances;
    CREATE TRIGGER trg_guard_renter_one_off_grants
      BEFORE INSERT OR UPDATE OF credits ON public.message_pack_balances
      FOR EACH ROW EXECUTE FUNCTION public.guard_renter_one_off_grants();
  END IF;
END
$d66$;

REVOKE EXECUTE ON FUNCTION public.guard_renter_one_off_grants() FROM PUBLIC, anon, authenticated;
