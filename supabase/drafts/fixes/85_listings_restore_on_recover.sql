-- Draft 85: a host's listings come back when the account is restored (fix list Dec 7 2026, item 13).
-- Finding: feature-regression-1202-final.md row 7: "host delete deactivates listings and recover does not reactivate them".
-- delete-account (deployed v2) sets every listing is_active=false, is_paused=true on delete and does nothing to listings on recover.
-- Fix in the database, so it works with the deployed delete-account as it is (no function deploy needed):
--   * listings.hidden_by_account_deletion text NULL: 'live' or 'paused' = the listing's state when the account was deleted.
--   * AFTER UPDATE OF is_deleted trigger on users (SECURITY DEFINER):
--       false -> true : every listing that was on (is_active) is marked with its state and switched off.
--       true -> false : every marked listing goes back to that state (live, or paused if the host had paused it); mark cleared.
--     Listings the host had already turned off before deleting stay off. delete-account's own "switch everything off" update still runs
--     after the trigger; the marks are already set by then, so restore is correct.
--   * One-time backfill: listings of hosts who already restored (not deleted now) with is_active=false AND is_paused=true and no
--     mark are NOT touched (we cannot tell whether the host or the deletion turned them off). Production today: 0 soft-deleted users.
BEGIN;

ALTER TABLE public.listings ADD COLUMN IF NOT EXISTS hidden_by_account_deletion text
  CHECK (hidden_by_account_deletion IN ('live', 'paused'));
COMMENT ON COLUMN public.listings.hidden_by_account_deletion IS
  'Set by the server when the host deletes the account (state before: live/paused); used to restore on recover. Draft 85.';

CREATE OR REPLACE FUNCTION private.listings_follow_account_deletion()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF coalesce(NEW.is_deleted, false) AND NOT coalesce(OLD.is_deleted, false) THEN
    UPDATE public.listings l
       SET hidden_by_account_deletion = CASE WHEN coalesce(l.is_paused, false) THEN 'paused' ELSE 'live' END,
           is_active = false,
           is_paused = true
     WHERE l.host_id = NEW.id AND coalesce(l.is_active, false) AND l.hidden_by_account_deletion IS NULL;
  ELSIF NOT coalesce(NEW.is_deleted, false) AND coalesce(OLD.is_deleted, false) THEN
    UPDATE public.listings l
       SET is_active = true,
           is_paused = (l.hidden_by_account_deletion = 'paused'),
           hidden_by_account_deletion = NULL
     WHERE l.host_id = NEW.id AND l.hidden_by_account_deletion IS NOT NULL;
  END IF;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION private.listings_follow_account_deletion() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER users_listings_follow_account_deletion
  AFTER UPDATE OF is_deleted ON public.users
  FOR EACH ROW WHEN (NEW.is_deleted IS DISTINCT FROM OLD.is_deleted)
  EXECUTE FUNCTION private.listings_follow_account_deletion();

COMMIT;
