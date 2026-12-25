-- Rollback for draft 201 (Pi Phase 2 listing breakdown cache). The function falls back to its isolate-memory cache.
BEGIN;
DROP TABLE IF EXISTS public.pi_listing_breakdown_cache;
COMMIT;
