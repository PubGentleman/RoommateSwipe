-- Additive columns so group-to-listing matching and ID verification can read/write
-- what the current app and edge functions expect. No drops, no rewrites of existing
-- columns. Generated columns alias existing source-of-truth fields (rent, is_active,
-- group_status) so the edge function can select price/available/status.

-- profiles: apartment prefs used by match-groups-to-listings (from 018_transit_matching)
-- preferred_neighborhoods already exists on hosted profiles and is skipped.
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS desired_bedrooms INTEGER,
  ADD COLUMN IF NOT EXISTS budget_per_person_min INTEGER,
  ADD COLUMN IF NOT EXISTS budget_per_person_max INTEGER,
  ADD COLUMN IF NOT EXISTS preferred_trains TEXT[],
  ADD COLUMN IF NOT EXISTS amenity_must_haves TEXT[],
  ADD COLUMN IF NOT EXISTS location_flexible BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS wfh BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS apartment_prefs_complete BOOLEAN DEFAULT false;

-- users: plan fields the matcher reads; identity fields the Plaid webhook writes.
-- identity_verified / identity_verified_at / background_check_status had no prior
-- ADD COLUMN migration but the live functions update them.
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS host_plan TEXT DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS host_listings_included INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS host_free_boosts_remaining INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS host_is_verified_agent BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS host_agent_verification_paid BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS agent_plan TEXT DEFAULT 'pay_per_use',
  ADD COLUMN IF NOT EXISTS identity_verified BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS identity_verified_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS background_check_status TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'users_agent_plan_check'
  ) THEN
    ALTER TABLE public.users
      ADD CONSTRAINT users_agent_plan_check
      CHECK (agent_plan IS NULL OR agent_plan IN ('pay_per_use', 'starter', 'pro', 'business'));
  END IF;
END $$;

-- listings: 023 rooms fields (CHECK rooms_available >= 1 is NOT applied: the existing
-- 1BR listing would become invalid if host_lives_in were set true).
ALTER TABLE public.listings
  ADD COLUMN IF NOT EXISTS host_lives_in BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS existing_roommates_count INTEGER NOT NULL DEFAULT 0;

ALTER TABLE public.listings
  ADD COLUMN IF NOT EXISTS rooms_available INTEGER GENERATED ALWAYS AS (
    bedrooms - CASE WHEN host_lives_in THEN 1 ELSE 0 END - existing_roommates_count
  ) STORED;

-- App listingService reads/writes `rent`. The matcher selects `price`.
ALTER TABLE public.listings
  ADD COLUMN IF NOT EXISTS price INTEGER GENERATED ALWAYS AS (rent) STORED;

-- App listingService uses is_active / is_paused / is_rented. The matcher filters `available`.
ALTER TABLE public.listings
  ADD COLUMN IF NOT EXISTS available BOOLEAN GENERATED ALWAYS AS (
    is_active AND NOT COALESCE(is_paused, false) AND NOT COALESCE(is_rented, false)
  ) STORED;

CREATE INDEX IF NOT EXISTS idx_listings_rooms_available ON public.listings(rooms_available);

-- App services use group_status. The matcher filters status = 'active'.
-- groups currently has 0 rows, so this is safe.
ALTER TABLE public.groups
  ADD COLUMN IF NOT EXISTS status TEXT GENERATED ALWAYS AS (group_status) STORED;
