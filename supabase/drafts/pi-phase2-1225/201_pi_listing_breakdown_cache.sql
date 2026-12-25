-- Draft 201 (Dec 25 2026, Pi Phase 2): logistics-only cache for plain-English listing breakdowns.
-- NOT APPLIED. The pi-listing-breakdown function works without this table (isolate-memory cache only); apply it so the cache is shared
-- across function instances and cold starts.
--
-- Key: (listing_id, listing_updated_at). When a listing changes, listings.updated_at changes, so the old row is simply never read again.
-- Content: the breakdown JSON built ONLY from listing logistics (rent, room type, neighborhood/transit, move-in/lease, house rules,
-- 2 host questions). No user id, no profile, no budget: the renter's budget delta is computed client-side.
-- Access: RLS on, no policies, revoked from anon/authenticated/public; only service_role (the Edge Function) reads or writes.
-- ROLLBACK: 201_pi_listing_breakdown_cache.rollback.sql
BEGIN;

CREATE TABLE IF NOT EXISTS public.pi_listing_breakdown_cache (
  listing_id uuid NOT NULL REFERENCES public.listings(id) ON DELETE CASCADE,
  listing_updated_at timestamptz NOT NULL,
  breakdown jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (listing_id, listing_updated_at)
);

ALTER TABLE public.pi_listing_breakdown_cache ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.pi_listing_breakdown_cache FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.pi_listing_breakdown_cache TO service_role;

COMMIT;
