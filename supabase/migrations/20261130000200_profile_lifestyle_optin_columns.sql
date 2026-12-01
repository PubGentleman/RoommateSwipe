-- Lifestyle + opt-in columns, gender normalization (R6), 18+ flag (R2). FILE ONLY.

-- Lifestyle (allow-listed, used for matching).
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS work_hours        text CHECK (work_hours IS NULL OR work_hours IN ('day','evening','night','variable')),
  ADD COLUMN IF NOT EXISTS wfh_days          smallint CHECK (wfh_days IS NULL OR wfh_days BETWEEN 0 AND 7),
  ADD COLUMN IF NOT EXISTS home_during_day   boolean,
  ADD COLUMN IF NOT EXISTS drinking          text,
  ADD COLUMN IF NOT EXISTS drugs_in_home     text,
  -- R6: a household gender preference only applies after the user explicitly opts in.
  ADD COLUMN IF NOT EXISTS gender_filter_opt_in boolean NOT NULL DEFAULT false;

-- Age / zodiac opt-ins (owner override of Legal R2, Nov 30 2026, 5:35 PM ET).
-- Every per-user setting defaults OFF with no prefilled range; nothing counts until the user turns it on.
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS age_range_opt_in     boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS preferred_age_min    smallint,
  ADD COLUMN IF NOT EXISTS preferred_age_max    smallint,
  ADD COLUMN IF NOT EXISTS zodiac_sign_selected text,
  ADD COLUMN IF NOT EXISTS zodiac_show_opt_in   boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS zodiac_count_opt_in  boolean NOT NULL DEFAULT false;
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_age_range_valid;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_age_range_valid CHECK (
  (preferred_age_min IS NULL OR preferred_age_min >= 18) AND
  (preferred_age_max IS NULL OR preferred_age_max <= 99) AND
  (preferred_age_min IS NULL OR preferred_age_max IS NULL OR preferred_age_min <= preferred_age_max));
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_zodiac_sign_valid;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_zodiac_sign_valid CHECK (zodiac_sign_selected IS NULL OR zodiac_sign_selected IN
  ('aries','taurus','gemini','cancer','leo','virgo','libra','scorpio','sagittarius','capricorn','aquarius','pisces'));

-- DECISION FOR ERROL/LEGAL: existing users with a non-'any' household preference start with
-- gender_filter_opt_in = false (preference not applied) until they re-confirm it in the app.
-- Alternative (treat the old choice as the opt-in) — uncomment only if Legal agrees:
-- UPDATE public.profiles SET gender_filter_opt_in = true
--  WHERE household_gender_preference IS NOT NULL AND household_gender_preference <> 'any';

-- Users: self-description and an 18+ flag hosts see instead of age.
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS gender_self_description text,
  ADD COLUMN IF NOT EXISTS adult_verified boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION public.set_adult_verified() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW.adult_verified := NEW.birthday IS NOT NULL AND NEW.birthday::date <= (current_date - interval '18 years');
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_set_adult_verified ON public.users;
CREATE TRIGGER trg_set_adult_verified BEFORE INSERT OR UPDATE OF birthday ON public.users
  FOR EACH ROW EXECUTE FUNCTION public.set_adult_verified();
UPDATE public.users SET adult_verified = (birthday IS NOT NULL AND birthday::date <= (current_date - interval '18 years'));

-- R6 / Legal Q&A #1: web saved capitalized labels ("Female", "Non-binary", "Prefer not to say").
UPDATE public.users SET gender = CASE lower(regexp_replace(trim(gender), '[\s-]+', '_', 'g'))
    WHEN 'female' THEN 'woman' WHEN 'woman' THEN 'woman'
    WHEN 'male' THEN 'man' WHEN 'man' THEN 'man'
    WHEN 'non_binary' THEN 'nonbinary' WHEN 'nonbinary' THEN 'nonbinary' WHEN 'other' THEN 'nonbinary'
    WHEN 'self_describe' THEN 'self_describe'
    WHEN 'prefer_not_to_say' THEN 'prefer_not_to_say'
    ELSE NULL END
 WHERE gender IS NOT NULL;
-- NOTE: if users.gender has a CHECK/enum on the old values, update it first; and if any code
-- still compares to 'female'/'male', it goes through normalizeSelfGender (accepts both).

-- Opt-in adoption counts (Addendum A6: "log how many users turn it on").
CREATE OR REPLACE VIEW public.matching_optin_adoption AS
SELECT count(*) FILTER (WHERE age_range_opt_in)                           AS age_range_users,
       count(*) FILTER (WHERE zodiac_show_opt_in AND zodiac_count_opt_in) AS zodiac_users,
       count(*) FILTER (WHERE gender_filter_opt_in)                       AS gender_filter_users,
       count(*)                                                            AS total_profiles
FROM public.profiles;
REVOKE ALL ON public.matching_optin_adoption FROM anon, authenticated;
