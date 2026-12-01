-- Smart matching v1 (smart-v1). FILE ONLY — not applied to hosted Supabase.
-- Deploy order: run 0100 → 0200 → 0300 → 0400 BEFORE deploying the updated Edge Functions
-- (calculate-match-scores selects columns added in 0200).
-- Table/column names come from the app code; confirm against a schema dump first.

-- 1) Learning signals (swipes + outcomes). Lifestyle-category similarity vectors only.
CREATE TABLE IF NOT EXISTS public.match_learning_signals (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id       uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  target_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  signal_type   text NOT NULL CHECK (signal_type IN
                  ('like','super_like','pass','match','reply','multi_message','moved_in','stated_success','unmatch','block')),
  features      jsonb,           -- {category: similarity 0..1}; never profile attributes
  score         numeric,
  confidence    numeric,
  explore       boolean NOT NULL DEFAULT false,
  model_version text NOT NULL DEFAULT 'smart-v1',
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS match_learning_signals_user_idx ON public.match_learning_signals (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS match_learning_signals_pair_idx ON public.match_learning_signals (user_id, target_user_id);
-- One outcome row per pair for outcome types written by triggers.
CREATE UNIQUE INDEX IF NOT EXISTS match_learning_signals_outcome_once
  ON public.match_learning_signals (user_id, target_user_id, signal_type)
  WHERE signal_type IN ('match','reply','multi_message','moved_in','stated_success');

ALTER TABLE public.match_learning_signals ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS mls_select_own ON public.match_learning_signals;
CREATE POLICY mls_select_own ON public.match_learning_signals FOR SELECT USING (user_id = auth.uid());
DROP POLICY IF EXISTS mls_insert_own ON public.match_learning_signals;
-- Clients may insert only swipe-type signals for themselves; outcomes come from triggers.
CREATE POLICY mls_insert_own ON public.match_learning_signals FOR INSERT
  WITH CHECK (user_id = auth.uid() AND signal_type IN ('like','super_like','pass','unmatch','block','stated_success'));
-- No UPDATE/DELETE policies: rows are append-only for clients.

-- 2) Per-user learned category multipliers (bounded 0.8–1.2 = ±20%).
CREATE TABLE IF NOT EXISTS public.match_preference_models (
  user_id       uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  adjustments   jsonb NOT NULL,
  signal_count  integer NOT NULL DEFAULT 0,
  model_version text NOT NULL DEFAULT 'smart-v1',
  updated_at    timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.match_preference_models ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS mpm_rw_own ON public.match_preference_models;
CREATE POLICY mpm_rw_own ON public.match_preference_models FOR ALL USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- Server-side clamp so a tampered client can't exceed ±20% for any category.
CREATE OR REPLACE FUNCTION public.clamp_match_preference_model() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE k text; v numeric; out jsonb := '{}'::jsonb;
BEGIN
  FOR k, v IN SELECT key, (value)::text::numeric FROM jsonb_each(NEW.adjustments) LOOP
    out := out || jsonb_build_object(k, GREATEST(0.8, LEAST(1.2, v)));
  END LOOP;
  NEW.adjustments := out;
  RETURN NEW;
EXCEPTION WHEN others THEN
  RAISE EXCEPTION 'invalid adjustments';
END $$;
DROP TRIGGER IF EXISTS trg_clamp_mpm ON public.match_preference_models;
CREATE TRIGGER trg_clamp_mpm BEFORE INSERT OR UPDATE ON public.match_preference_models
  FOR EACH ROW EXECUTE FUNCTION public.clamp_match_preference_model();

-- 3) Outcome triggers: mutual match, first reply, sustained chat (each side ≥ 3 messages).
CREATE OR REPLACE FUNCTION public.mls_on_match() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO match_learning_signals (user_id, target_user_id, signal_type)
  VALUES (NEW.user_id_1, NEW.user_id_2, 'match'), (NEW.user_id_2, NEW.user_id_1, 'match')
  ON CONFLICT DO NOTHING;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_mls_on_match ON public.matches;
CREATE TRIGGER trg_mls_on_match AFTER INSERT ON public.matches
  FOR EACH ROW EXECUTE FUNCTION public.mls_on_match();

CREATE OR REPLACE FUNCTION public.mls_on_message() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE m record; other uuid; mine int; theirs int;
BEGIN
  SELECT user_id_1, user_id_2 INTO m FROM matches WHERE id = NEW.match_id;
  IF NOT FOUND THEN RETURN NEW; END IF;
  other := CASE WHEN m.user_id_1 = NEW.sender_id THEN m.user_id_2 ELSE m.user_id_1 END;
  SELECT count(*) FILTER (WHERE sender_id = NEW.sender_id), count(*) FILTER (WHERE sender_id = other)
    INTO mine, theirs FROM messages WHERE match_id = NEW.match_id;
  IF mine >= 1 AND theirs >= 1 THEN
    INSERT INTO match_learning_signals (user_id, target_user_id, signal_type)
    VALUES (NEW.sender_id, other, 'reply'), (other, NEW.sender_id, 'reply') ON CONFLICT DO NOTHING;
  END IF;
  IF mine >= 3 AND theirs >= 3 THEN
    INSERT INTO match_learning_signals (user_id, target_user_id, signal_type)
    VALUES (NEW.sender_id, other, 'multi_message'), (other, NEW.sender_id, 'multi_message') ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_mls_on_message ON public.messages;
CREATE TRIGGER trg_mls_on_message AFTER INSERT ON public.messages
  FOR EACH ROW EXECUTE FUNCTION public.mls_on_message();

-- 4) Metrics (aggregate only; service role / dashboards).
CREATE OR REPLACE VIEW public.matching_metrics_daily AS
SELECT date_trunc('day', created_at) AS day,
       model_version,
       count(*) FILTER (WHERE signal_type IN ('like','super_like'))                     AS likes,
       count(*) FILTER (WHERE signal_type = 'pass')                                      AS passes,
       count(*) FILTER (WHERE signal_type = 'match')                                     AS matches,
       count(*) FILTER (WHERE signal_type = 'reply')                                     AS replies,
       count(*) FILTER (WHERE signal_type = 'multi_message')                             AS sustained_chats,
       count(*) FILTER (WHERE signal_type IN ('moved_in','stated_success'))              AS successes,
       count(*) FILTER (WHERE explore)                                                   AS explore_impressions,
       avg(score) FILTER (WHERE signal_type IN ('like','super_like','pass'))              AS avg_swiped_score,
       avg(confidence) FILTER (WHERE signal_type IN ('like','super_like','pass'))         AS avg_swiped_confidence
FROM public.match_learning_signals
GROUP BY 1, 2;
REVOKE ALL ON public.matching_metrics_daily FROM anon, authenticated;

-- 5) "Notify me when new people who fit join" (empty-deck action c).
CREATE TABLE IF NOT EXISTS public.deck_new_match_alerts (
  user_id     uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  enabled     boolean NOT NULL DEFAULT false,
  city        text,
  filters     jsonb NOT NULL DEFAULT '{}'::jsonb,
  min_score   numeric,
  last_notified_at timestamptz,
  updated_at  timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.deck_new_match_alerts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS dnma_rw_own ON public.deck_new_match_alerts;
CREATE POLICY dnma_rw_own ON public.deck_new_match_alerts FOR ALL USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- 6) Opt-in boost audit log (Addendum A6: log every application; counts only, no ages).
CREATE TABLE IF NOT EXISTS public.matching_optin_boost_log (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  kind         text NOT NULL CHECK (kind IN ('age','zodiac')),
  viewer_id    uuid NOT NULL,
  candidate_id uuid NOT NULL,
  points       numeric NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.matching_optin_boost_log ENABLE ROW LEVEL SECURITY; -- no policies: service role only
-- (adoption counts view lives in 0200, after the opt-in columns exist)

-- 7) Deterministic explain-match cache.
ALTER TABLE public.match_explanations ADD COLUMN IF NOT EXISTS model_version text;
-- If duplicates exist, keep one row per pair (cache; regenerates on demand) before the unique index:
DELETE FROM public.match_explanations a USING public.match_explanations b
 WHERE a.requester_id = b.requester_id AND a.target_profile_id = b.target_profile_id AND a.ctid < b.ctid;
CREATE UNIQUE INDEX IF NOT EXISTS match_explanations_pair_uidx
  ON public.match_explanations (requester_id, target_profile_id);
