-- Migration 123: Backfill missing columns surfaced by production smoke-test
--
-- Bug 1: discoverService.applyDealbreakerFilter selects pet_type / guest_policy
--        from profiles but those columns were never created. PostgREST returns
--        HTTP 400 and the dealbreaker filter silently breaks roommate discovery.
--
-- Bug 2: AuthContext, agentMatchmakerService, activity-nudge edge function and
--        ~10 other call sites read/write users.last_active_at but the migration
--        that added it (043_activity_decay.sql) never landed in production.
--        PostgREST returns HTTP 400 ("PGRST204 column not found") on every
--        login + heartbeat write, polluting logs.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS pet_type TEXT,
  ADD COLUMN IF NOT EXISTS guest_policy TEXT;

COMMENT ON COLUMN public.profiles.pet_type IS 'cat | dog | other | none — used by no_cats / no_dogs dealbreakers';
COMMENT ON COLUMN public.profiles.guest_policy IS 'rarely | sometimes | frequently — used by no_overnight_guests dealbreaker';

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS last_active_at TIMESTAMPTZ DEFAULT NOW();

CREATE INDEX IF NOT EXISTS idx_users_last_active_at ON public.users(last_active_at DESC);
