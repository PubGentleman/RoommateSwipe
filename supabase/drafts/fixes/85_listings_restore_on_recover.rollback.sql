-- Rollback for draft 85. Listings currently marked keep their present (off) state; the mark column is dropped.
BEGIN;
DROP TRIGGER IF EXISTS users_listings_follow_account_deletion ON public.users;
DROP FUNCTION IF EXISTS private.listings_follow_account_deletion();
ALTER TABLE public.listings DROP COLUMN IF EXISTS hidden_by_account_deletion;
COMMIT;
