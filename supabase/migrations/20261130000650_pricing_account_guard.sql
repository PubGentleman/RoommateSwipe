-- Pricing fixes (Errol, Nov 30 2026 ~5:59 PM ET). FILES ONLY — not applied to hosted Supabase.
-- Run after 20261130000600_plan_catalog.sql. Review with Errol before applying.

-- 1. Facts the server-side account check needs (create-checkout-session → planAllowedForAccount).
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS brokerage_name text,
  ADD COLUMN IF NOT EXISTS owner_attested_at timestamptz,
  ADD COLUMN IF NOT EXISTS beta_plan_override text;          -- explicit, labeled beta upgrade only

-- 2. Stop agents/companies switching themselves to "individual host" for cheaper host pricing.
--    Only the service role (support/admin) can change host_type away from agent/company, and a
--    user with a license record can never be an individual host.
CREATE OR REPLACE FUNCTION public.guard_host_type_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.host_type IS DISTINCT FROM OLD.host_type THEN
    IF coalesce(auth.role(), '') <> 'service_role' THEN
      IF OLD.host_type IN ('agent','company') THEN
        RAISE EXCEPTION 'host_type change from % needs support review', OLD.host_type USING ERRCODE = '42501';
      END IF;
      IF coalesce(NEW.host_type, 'individual') = 'individual'
         AND EXISTS (SELECT 1 FROM public.license_records lr WHERE lr.user_id = NEW.id) THEN
        RAISE EXCEPTION 'licensed users use agent or company plans' USING ERRCODE = '42501';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END $$;
-- license_records is created in 20261130000700_license_verification.sql; create the trigger there
-- if you apply files out of order. Postgres resolves the table at call time, so order is fine.
DROP TRIGGER IF EXISTS trg_guard_host_type_change ON public.users;
CREATE TRIGGER trg_guard_host_type_change BEFORE UPDATE OF host_type ON public.users
  FOR EACH ROW EXECUTE FUNCTION public.guard_host_type_change();

-- 3. Subscriptions must name a catalog plan that matches the account type; renters never pay.
CREATE OR REPLACE FUNCTION public.guard_subscription_plan() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE acct text; cat_type text;
BEGIN
  SELECT CASE WHEN u.role = 'renter' THEN 'renter'
              WHEN u.host_type IN ('agent','company') THEN u.host_type ELSE 'host' END
    INTO acct FROM public.users u WHERE u.id = NEW.user_id;
  SELECT account_type INTO cat_type FROM public.plan_catalog WHERE plan_id = NEW.plan;
  IF NEW.status IN ('active','trialing') THEN
    IF acct = 'renter' THEN
      RAISE EXCEPTION 'renters are free; no paid renter plans' USING ERRCODE = '23514';
    END IF;
    IF cat_type IS NULL THEN
      -- legacy ids (agent_starter, starter, …) are tolerated only for rows that already exist
      IF TG_OP = 'INSERT' THEN RAISE EXCEPTION 'unknown plan %', NEW.plan USING ERRCODE = '23514'; END IF;
    ELSIF cat_type <> acct THEN
      RAISE EXCEPTION 'plan % is for % accounts', NEW.plan, cat_type USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_guard_subscription_plan ON public.subscriptions;
CREATE TRIGGER trg_guard_subscription_plan BEFORE INSERT OR UPDATE OF plan, status ON public.subscriptions
  FOR EACH ROW EXECUTE FUNCTION public.guard_subscription_plan();

-- 4. Chat packs never expire (Apple 3.1.1; pricing §6). A balance, not a "today only" counter.
CREATE TABLE IF NOT EXISTS public.message_pack_balances (
  user_id uuid PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  credits integer NOT NULL DEFAULT 0 CHECK (credits >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.message_pack_balances ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS message_pack_select_own ON public.message_pack_balances;
CREATE POLICY message_pack_select_own ON public.message_pack_balances FOR SELECT USING (auth.uid() = user_id);
-- Writes only via service role (stripe-webhook fulfilment — TODO, the pack fulfilment code path
-- is not in this build) and consume_message_credit().
CREATE OR REPLACE FUNCTION public.consume_message_credit() RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE ok boolean;
BEGIN
  UPDATE public.message_pack_balances SET credits = credits - 1, updated_at = now()
   WHERE user_id = auth.uid() AND credits > 0 RETURNING true INTO ok;
  RETURN coalesce(ok, false);
END $$;
REVOKE ALL ON FUNCTION public.consume_message_credit() FROM public;
GRANT EXECUTE ON FUNCTION public.consume_message_credit() TO authenticated;

-- 5. Pay Per Use is gone: move existing agents to Agent Free (no charge involved).
-- Preview first:  SELECT count(*) FROM public.users WHERE host_type='agent' AND agent_plan IN ('pay_per_use', NULL);
UPDATE public.users SET agent_plan = 'free' WHERE host_type = 'agent' AND (agent_plan IS NULL OR agent_plan = 'pay_per_use');
