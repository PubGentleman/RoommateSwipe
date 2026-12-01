-- Additive columns on existing tables. All IF NOT EXISTS, nullable or defaulted.
-- Skipped: 023 CHECK rooms_available >= 1; 00300/00200/00400/0950/0960 data UPDATE/DROP/RENAME;
-- false-positive report/team_members columns (hosted tables already use different names).

ALTER TABLE public.listings
  ADD COLUMN IF NOT EXISTS boost_active BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS boost_expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS boost_duration TEXT,
  ADD COLUMN IF NOT EXISTS boost_used_freeboost BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS boost_includes_featured_badge BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS boost_badge_label TEXT,
  ADD COLUMN IF NOT EXISTS transit_info JSONB,
  ADD COLUMN IF NOT EXISTS walk_score_label TEXT,
  ADD COLUMN IF NOT EXISTS transit_score_label TEXT,
  ADD COLUMN IF NOT EXISTS host_name TEXT,
  ADD COLUMN IF NOT EXISTS host_profile_id UUID,
  ADD COLUMN IF NOT EXISTS existing_roommates INTEGER,
  ADD COLUMN IF NOT EXISTS rented_date DATE,
  ADD COLUMN IF NOT EXISTS requires_background_check BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS average_rating NUMERIC,
  ADD COLUMN IF NOT EXISTS not_publicly_assisted_attested_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS not_publicly_assisted_attestation_version TEXT;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS instagram_handle TEXT,
  ADD COLUMN IF NOT EXISTS space_photos TEXT[],
  ADD COLUMN IF NOT EXISTS safety_mode_enabled BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS profile_note TEXT,
  ADD COLUMN IF NOT EXISTS host_tier TEXT,
  ADD COLUMN IF NOT EXISTS cover_photo_url TEXT,
  ADD COLUMN IF NOT EXISTS work_hours TEXT,
  ADD COLUMN IF NOT EXISTS wfh_days SMALLINT,
  ADD COLUMN IF NOT EXISTS home_during_day BOOLEAN,
  ADD COLUMN IF NOT EXISTS drugs_in_home TEXT,
  ADD COLUMN IF NOT EXISTS gender_filter_opt_in BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS age_range_opt_in BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS preferred_age_min SMALLINT,
  ADD COLUMN IF NOT EXISTS preferred_age_max SMALLINT,
  ADD COLUMN IF NOT EXISTS zodiac_sign_selected TEXT,
  ADD COLUMN IF NOT EXISTS zodiac_show_opt_in BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS zodiac_count_opt_in BOOLEAN NOT NULL DEFAULT false;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='profiles_work_hours_check') THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_work_hours_check
      CHECK (work_hours IS NULL OR work_hours IN ('day','evening','night','variable'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='profiles_wfh_days_check') THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_wfh_days_check
      CHECK (wfh_days IS NULL OR wfh_days BETWEEN 0 AND 7);
  END IF;
END $$;

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS gender_self_description TEXT,
  ADD COLUMN IF NOT EXISTS adult_verified BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS brokerage_name TEXT,
  ADD COLUMN IF NOT EXISTS status TEXT,
  ADD COLUMN IF NOT EXISTS premium_until TIMESTAMPTZ;

ALTER TABLE public.groups
  ADD COLUMN IF NOT EXISTS type TEXT,
  ADD COLUMN IF NOT EXISTS listing_id UUID,
  ADD COLUMN IF NOT EXISTS host_id UUID,
  ADD COLUMN IF NOT EXISTS listing_address TEXT,
  ADD COLUMN IF NOT EXISTS is_archived BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS inquiry_status TEXT,
  ADD COLUMN IF NOT EXISTS address_revealed BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS settings JSONB;

ALTER TABLE public.group_members
  ADD COLUMN IF NOT EXISTS is_host BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS muted BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS nickname TEXT,
  ADD COLUMN IF NOT EXISTS last_read_message_id UUID;

ALTER TABLE public.matches
  ADD COLUMN IF NOT EXISTS last_renter_message_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS last_agent_response_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS response_status TEXT,
  ADD COLUMN IF NOT EXISTS is_support_thread BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS support_status TEXT,
  ADD COLUMN IF NOT EXISTS closed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS closed_by UUID;

CREATE INDEX IF NOT EXISTS idx_users_status ON public.users(status);
CREATE INDEX IF NOT EXISTS idx_users_premium_until ON public.users(premium_until) WHERE premium_until IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_matches_support ON public.matches(is_support_thread) WHERE is_support_thread = true;
