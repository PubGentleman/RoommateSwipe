-- generate_referral_code() is a trigger function (now SECURITY DEFINER). It must never be callable through the API.
-- Trigger firing does not check EXECUTE, so this does not affect inserts.
-- Rollback: grant execute on function public.generate_referral_code() to public, anon, authenticated;
revoke all on function public.generate_referral_code() from public, anon, authenticated;
