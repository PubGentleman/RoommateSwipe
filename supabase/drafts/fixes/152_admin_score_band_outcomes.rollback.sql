-- Rollback for draft 152: drops the admin score-band outcome summary. Read-only function; no data is touched.
drop function if exists public.admin_score_band_outcomes(timestamptz, timestamptz);
