-- STATUS CORRECTION (Dec 25 2026, CTO-120): this change IS LIVE in production (lnjupgvvsbdooomvdjho).
-- The older "NOT APPLIED" / "PROPOSED" wording below is historical. Do NOT re-run it against production.
-- See supabase/migrations/README.md.
-- DRAFT ONLY. NOT APPLIED to production.
-- Agent & company offers: new accounts should default to OFF (opt-in), matching the beta where agents/companies are off.
-- Default-only change: existing rows are NOT updated (no backfill).
-- Column lives on public.users (see 059_renter_agent_company_opt_out.sql, which added it with DEFAULT true).

ALTER TABLE public.users ALTER COLUMN accept_agent_offers SET DEFAULT false;

-- Rollback:
-- ALTER TABLE public.users ALTER COLUMN accept_agent_offers SET DEFAULT true;
