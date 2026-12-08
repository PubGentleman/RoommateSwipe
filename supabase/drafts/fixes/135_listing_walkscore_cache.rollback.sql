-- Rollback for draft 135 (listing Walk Score cache). Drops the guard trigger, its function and the walkscore_meta column.
-- Saved walk_score / transit_score values are kept (they were empty before).
DROP TRIGGER IF EXISTS listings_walkscore_guard ON public.listings;
DROP FUNCTION IF EXISTS public.listings_walkscore_guard();
ALTER TABLE public.listings DROP COLUMN IF EXISTS walkscore_meta;
