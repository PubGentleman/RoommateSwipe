-- Remove the business-email requirement for agent/company signups.
-- Beta-friendly: lets professionals sign up with any email (gmail, yahoo, etc).
-- The trigger + helper function from migration 067 are dropped entirely.
-- The blocked_email_domains and whitelisted_emails tables are kept so we can
-- re-enable the gate later by re-running migration 067 if needed.

DROP TRIGGER IF EXISTS check_agent_company_email ON auth.users;
DROP FUNCTION IF EXISTS public.check_agent_company_email_domain();
