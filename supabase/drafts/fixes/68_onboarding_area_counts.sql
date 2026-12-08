-- Draft 68 (UNAPPLIED): bucketed, anonymous counts for the first-profile wizard payoff screen
-- ("renters looking in your neighborhoods" / "active listings in your neighborhoods").
-- Client: screens/web/WebFirstProfileWizardScreen.tsx calls it ONLY when utils/firstProfileWizard.ts
-- ONBOARDING_AREA_COUNTS_ENABLED is flipped to true (it ships false). Until then the payoff shows a static, honest message.
-- Privacy rules: signed-in callers only; never returns ids, names or exact counts; anything under 10 is 'few'
-- (so 0 vs 1-9 is not distinguishable); restricted, deleted and unfinished accounts and the caller are not counted.
-- No new columns, no writes. Pi ranking, host swiping and filter_roommate_candidates are untouched.
-- Do not apply without Elon's go. Rollback: 68_onboarding_area_counts.rollback.sql
-- Test: 68_onboarding_area_counts.test_always_aborts.sql

CREATE OR REPLACE FUNCTION public.onboarding_area_counts(p_areas text[])
RETURNS TABLE (renters_bucket text, listings_bucket text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  me uuid := auth.uid();
  areas text[];
  r bigint;
  l bigint;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not signed in' USING ERRCODE = '42501'; END IF;
  areas := (SELECT coalesce(array_agg(DISTINCT a), '{}') FROM (SELECT unnest(p_areas[1:5]) AS a) s WHERE a IS NOT NULL AND length(a) <= 80);
  IF cardinality(areas) = 0 THEN RETURN QUERY SELECT 'few'::text, 'few'::text; RETURN; END IF;

  SELECT count(*) INTO r
    FROM public.users u JOIN public.profiles p ON p.user_id = u.id
   WHERE u.role = 'renter' AND u.id <> me
     AND u.deleted_at IS NULL AND coalesce(u.account_restricted, false) = false AND u.restricted_reason IS NULL
     AND u.onboarding_step = 'complete'
     AND p.preferred_neighborhoods && areas;

  SELECT count(*) INTO l
    FROM public.listings li JOIN public.users h ON h.id = li.host_id
   WHERE li.is_active = true AND li.neighborhood = ANY (areas)
     AND h.deleted_at IS NULL AND coalesce(h.account_restricted, false) = false;

  RETURN QUERY SELECT
    CASE WHEN r >= 100 THEN '100+' WHEN r >= 50 THEN '50+' WHEN r >= 25 THEN '25+' WHEN r >= 10 THEN '10+' ELSE 'few' END,
    CASE WHEN l >= 100 THEN '100+' WHEN l >= 50 THEN '50+' WHEN l >= 25 THEN '25+' WHEN l >= 10 THEN '10+' ELSE 'few' END;
END $$;

REVOKE ALL ON FUNCTION public.onboarding_area_counts(text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.onboarding_area_counts(text[]) TO authenticated;
