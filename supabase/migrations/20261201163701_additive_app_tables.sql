-- Additive CREATE TABLE + owner RLS for tables the current app already calls.
-- Tightening vs repo originals: no USING (true) policies; policies limited to
-- authenticated; increment_ai_usage has a fixed search_path and is not granted to anon.
-- existing_roommates invite tokens use gen_random_uuid (no pgcrypto dependency).

-- 015
CREATE TABLE IF NOT EXISTS public.ai_conversations (
  id          UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id     UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  session_id  UUID NOT NULL DEFAULT gen_random_uuid(),
  role        TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  content     TEXT NOT NULL,
  created_at  TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_ai_conversations_user_session
  ON public.ai_conversations(user_id, session_id, created_at DESC);
ALTER TABLE public.ai_conversations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users manage own conversations"
  ON public.ai_conversations FOR ALL
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE TABLE IF NOT EXISTS public.ai_usage (
  id          UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id     UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  date        DATE NOT NULL DEFAULT CURRENT_DATE,
  message_count INT DEFAULT 0,
  UNIQUE(user_id, date)
);
ALTER TABLE public.ai_usage ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users read own usage"
  ON public.ai_usage FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public.increment_ai_usage(p_user_id UUID, p_date DATE)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.ai_usage (user_id, date, message_count)
  VALUES (p_user_id, p_date, 1)
  ON CONFLICT (user_id, date)
  DO UPDATE SET message_count = public.ai_usage.message_count + 1;
END;
$$;
REVOKE ALL ON FUNCTION public.increment_ai_usage(UUID, DATE) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.increment_ai_usage(UUID, DATE) FROM anon;
GRANT EXECUTE ON FUNCTION public.increment_ai_usage(UUID, DATE) TO authenticated, service_role;

-- 016 + 019 breakdown column
CREATE TABLE IF NOT EXISTS public.match_scores (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  target_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  score INTEGER NOT NULL DEFAULT 0,
  calculated_at TIMESTAMPTZ DEFAULT now(),
  breakdown JSONB DEFAULT '{}',
  UNIQUE(user_id, target_id)
);
CREATE INDEX IF NOT EXISTS idx_match_scores_user ON public.match_scores(user_id, score DESC);
CREATE INDEX IF NOT EXISTS idx_match_scores_target ON public.match_scores(target_id);
ALTER TABLE public.match_scores ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can read their own match scores"
  ON public.match_scores FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

-- 018
CREATE TABLE IF NOT EXISTS public.group_apartment_votes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id UUID NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
  listing_id UUID NOT NULL REFERENCES public.listings(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  vote TEXT CHECK (vote IN ('yes', 'no', 'maybe')),
  created_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(group_id, listing_id, user_id)
);
ALTER TABLE public.group_apartment_votes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Group members can vote"
  ON public.group_apartment_votes FOR ALL
  TO authenticated
  USING (
    auth.uid() = user_id
    AND auth.uid() IN (
      SELECT gm.user_id FROM public.group_members gm WHERE gm.group_id = group_apartment_votes.group_id
    )
  )
  WITH CHECK (
    auth.uid() = user_id
    AND auth.uid() IN (
      SELECT gm.user_id FROM public.group_members gm WHERE gm.group_id = group_apartment_votes.group_id
    )
  );
CREATE POLICY "Group members can see all votes in their group"
  ON public.group_apartment_votes FOR SELECT
  TO authenticated
  USING (
    auth.uid() IN (
      SELECT user_id FROM public.group_members WHERE group_id = group_apartment_votes.group_id
    )
  );

-- 021
CREATE TABLE IF NOT EXISTS public.ai_group_suggestions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  suggested_to_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  suggested_member_ids UUID[] NOT NULL,
  suggested_member_names TEXT[],
  avg_compatibility INTEGER NOT NULL,
  reason TEXT,
  status TEXT DEFAULT 'pending'
    CHECK (status IN ('pending', 'accepted', 'declined', 'expired')),
  group_id UUID REFERENCES public.groups(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT now(),
  expires_at TIMESTAMPTZ DEFAULT (now() + interval '48 hours'),
  notified_at TIMESTAMPTZ
);
ALTER TABLE public.ai_group_suggestions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users see their own suggestions"
  ON public.ai_group_suggestions FOR ALL
  TO authenticated
  USING (auth.uid() = suggested_to_user_id)
  WITH CHECK (auth.uid() = suggested_to_user_id);

-- 022
CREATE TABLE IF NOT EXISTS public.company_shortlisted_renters (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  company_host_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  renter_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  listing_id UUID REFERENCES public.listings(id) ON DELETE SET NULL,
  notes TEXT,
  shortlisted_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(company_host_id, renter_id, listing_id)
);
ALTER TABLE public.company_shortlisted_renters ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Company hosts manage their shortlist"
  ON public.company_shortlisted_renters FOR ALL
  TO authenticated
  USING (auth.uid() = company_host_id)
  WITH CHECK (auth.uid() = company_host_id);

CREATE TABLE IF NOT EXISTS public.company_group_invites (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  company_host_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  listing_id UUID NOT NULL REFERENCES public.listings(id) ON DELETE CASCADE,
  group_id UUID NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
  match_score INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','declined','expired')),
  ai_reason TEXT,
  sent_at TIMESTAMPTZ DEFAULT NOW(),
  responded_at TIMESTAMPTZ,
  UNIQUE(listing_id, group_id)
);
ALTER TABLE public.company_group_invites ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Company host manages invites"
  ON public.company_group_invites FOR ALL
  TO authenticated
  USING (auth.uid() = company_host_id)
  WITH CHECK (auth.uid() = company_host_id);
CREATE POLICY "Group members view their invites"
  ON public.company_group_invites FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.group_members
      WHERE group_members.group_id = company_group_invites.group_id
        AND group_members.user_id = auth.uid()
    )
  );

CREATE TABLE IF NOT EXISTS public.listing_fill_pipeline (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  listing_id UUID NOT NULL REFERENCES public.listings(id) ON DELETE CASCADE UNIQUE,
  days_vacant INTEGER DEFAULT 0,
  total_groups_matched INTEGER DEFAULT 0,
  total_invites_sent INTEGER DEFAULT 0,
  best_match_score INTEGER DEFAULT 0,
  projected_fill_date DATE,
  last_updated TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE public.listing_fill_pipeline ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Host views their pipeline"
  ON public.listing_fill_pipeline FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.listings
      WHERE listings.id = listing_fill_pipeline.listing_id
        AND listings.host_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.listings
      WHERE listings.id = listing_fill_pipeline.listing_id
        AND listings.host_id = auth.uid()
    )
  );

-- 024
CREATE TABLE IF NOT EXISTS public.existing_roommates (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  listing_id UUID NOT NULL REFERENCES public.listings(id) ON DELETE CASCADE,
  invite_token TEXT NOT NULL UNIQUE DEFAULT replace(gen_random_uuid()::text, '-', ''),
  first_name TEXT,
  age INTEGER,
  occupation TEXT,
  sleep_schedule TEXT CHECK (sleep_schedule IN ('early_bird','night_owl','flexible')),
  cleanliness INTEGER CHECK (cleanliness BETWEEN 1 AND 5),
  smoking BOOLEAN DEFAULT FALSE,
  pets BOOLEAN DEFAULT FALSE,
  lifestyle_tags TEXT[] DEFAULT '{}',
  guests_frequency TEXT CHECK (guests_frequency IN ('rarely','sometimes','often')),
  noise_level TEXT CHECK (noise_level IN ('quiet','moderate','lively')),
  profile_completed BOOLEAN DEFAULT FALSE,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE public.existing_roommates ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Host manages their existing roommates"
  ON public.existing_roommates FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.listings
      WHERE listings.id = existing_roommates.listing_id
        AND listings.host_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.listings
      WHERE listings.id = existing_roommates.listing_id
        AND listings.host_id = auth.uid()
    )
  );
CREATE INDEX IF NOT EXISTS idx_existing_roommates_token ON public.existing_roommates(invite_token);
CREATE INDEX IF NOT EXISTS idx_existing_roommates_listing ON public.existing_roommates(listing_id);

-- 028 (omitted the USING (true) "service role manages memory" policy)
CREATE TABLE IF NOT EXISTS public.user_ai_memory (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL UNIQUE,
  budget_stated INTEGER,
  move_in_timeline TEXT,
  dealbreakers TEXT[],
  must_haves TEXT[],
  preferred_neighborhoods TEXT[],
  preferred_trains TEXT[],
  work_schedule TEXT,
  social_preference TEXT,
  cleanliness_stated INTEGER,
  swipe_right_count INTEGER DEFAULT 0,
  swipe_left_count INTEGER DEFAULT 0,
  avg_compatibility_right NUMERIC(4,1),
  common_occupation_interest TEXT,
  memory_notes TEXT[],
  last_updated TIMESTAMPTZ DEFAULT NOW(),
  created_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE public.user_ai_memory ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users read own memory"
  ON public.user_ai_memory FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

CREATE TABLE IF NOT EXISTS public.match_explanations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  requester_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  target_profile_id UUID NOT NULL,
  explanation TEXT NOT NULL,
  compatibility_score INTEGER,
  top_reasons TEXT[],
  concerns TEXT[],
  created_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE public.match_explanations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users read own explanations"
  ON public.match_explanations FOR SELECT
  TO authenticated
  USING (auth.uid() = requester_id);
CREATE INDEX IF NOT EXISTS idx_match_explanations_requester
  ON public.match_explanations(requester_id, target_profile_id);

-- 029
CREATE TABLE IF NOT EXISTS public.daily_questions (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  question_text text NOT NULL,
  question_category text NOT NULL DEFAULT 'lifestyle',
  options jsonb NOT NULL DEFAULT '[]'::jsonb,
  selected_value text,
  answered_at timestamptz,
  used_in_matching boolean DEFAULT false,
  generated_at timestamptz DEFAULT now(),
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_daily_questions_user_id ON public.daily_questions(user_id);
CREATE INDEX IF NOT EXISTS idx_daily_questions_expires_at ON public.daily_questions(expires_at);
CREATE INDEX IF NOT EXISTS idx_daily_questions_user_active ON public.daily_questions(user_id, expires_at DESC);
ALTER TABLE public.daily_questions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can read own daily questions"
  ON public.daily_questions FOR SELECT TO authenticated
  USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own daily questions"
  ON public.daily_questions FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own daily questions"
  ON public.daily_questions FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);
