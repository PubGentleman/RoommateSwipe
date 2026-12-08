-- Draft 88: monthly free boosts for paid host plans + a server cap on boosts running at once (fix list Dec 7 2026, item 12).
-- Apply AFTER the boost branch drafts 72-73 (activate_listing_boost spends users.host_free_boosts_remaining).
-- Findings: boost-fix-1207.md gaps: free monthly boosts are never granted (host_free_boosts_remaining is 0 for everyone, nothing
-- writes it) and nothing on the server limits how many listings a host boosts at the same time.
-- Numbers = supabase/functions/_shared/pricing.ts (freeBoostsPerMonth / simultaneousBoosts), plan from users.host_plan / agent_plan
-- (kept in step by apply_provider_subscription):
--   individual host: none 0 free / 1 at once (free hosts may still buy boosts); starter 1 / 1; pro 1 / 3; business 2 / 10
--   agent (hidden in beta): pay_per_use 0 / 1; starter 2 / 3; pro 3 / 5; business 5 / 15
--   company (hidden in beta): none 0 / 1; starter 3 / 5; pro 5 / 10; business 10 / unlimited
--   * private.host_boost_quota(user) -> (free_per_month, max_live)
--   * private.grant_monthly_free_boosts(): sets host_free_boosts_remaining to the plan's monthly number for every host (a reset, not a
--     pile-up). Scheduled with pg_cron on the 1st of each month 05:05 UTC (00:05 New York); runs once now as well. No HTTP, no secret.
--   * BEFORE UPDATE OF host_plan, agent_plan on users: an upgrade mid-month tops the balance up to the new plan's number at once.
--   * BEFORE UPDATE OF boost_active, boost_expires_at on listings (listings_boost_cap): when a listing STARTS a boost (it was not live)
--     and the caller is signed in (activate_listing_boost with a credit or free boost), refuse if the host already has max_live live
--     boosts. Paid Stripe boosts (stripe-webhook, service role) are never refused after payment: create-checkout-session should check
--     the same cap before taking money (boost branch owns that file; noted in the report).
BEGIN;

CREATE OR REPLACE FUNCTION private.host_boost_quota(p_user_id uuid, OUT free_per_month integer, OUT max_live integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT
    CASE
      WHEN u.host_type = 'agent' THEN CASE u.agent_plan WHEN 'starter' THEN 2 WHEN 'pro' THEN 3 WHEN 'business' THEN 5 ELSE 0 END
      WHEN u.host_type = 'company' THEN CASE u.host_plan WHEN 'starter' THEN 3 WHEN 'pro' THEN 5 WHEN 'business' THEN 10 ELSE 0 END
      ELSE CASE u.host_plan WHEN 'starter' THEN 1 WHEN 'pro' THEN 1 WHEN 'business' THEN 2 ELSE 0 END
    END,
    CASE
      WHEN u.host_type = 'agent' THEN CASE u.agent_plan WHEN 'starter' THEN 3 WHEN 'pro' THEN 5 WHEN 'business' THEN 15 ELSE 1 END
      WHEN u.host_type = 'company' THEN CASE u.host_plan WHEN 'starter' THEN 5 WHEN 'pro' THEN 10 WHEN 'business' THEN -1 ELSE 1 END
      ELSE CASE u.host_plan WHEN 'starter' THEN 1 WHEN 'pro' THEN 3 WHEN 'business' THEN 10 ELSE 1 END
    END
  FROM public.users u WHERE u.id = p_user_id;
$$;
REVOKE ALL ON FUNCTION private.host_boost_quota(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.grant_monthly_free_boosts()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_n integer;
BEGIN
  UPDATE public.users u
     SET host_free_boosts_remaining = q.free_per_month
    FROM (SELECT x.id, (private.host_boost_quota(x.id)).free_per_month FROM public.users x WHERE x.role = 'host') q
   WHERE u.id = q.id AND coalesce(u.host_free_boosts_remaining, 0) IS DISTINCT FROM q.free_per_month;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n;
END $$;
REVOKE ALL ON FUNCTION private.grant_monthly_free_boosts() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.users_plan_free_boost_topup()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_new integer; v_old integer;
BEGIN
  IF NEW.host_plan IS NOT DISTINCT FROM OLD.host_plan AND NEW.agent_plan IS NOT DISTINCT FROM OLD.agent_plan THEN RETURN NEW; END IF;
  v_new := CASE
    WHEN NEW.host_type = 'agent' THEN CASE NEW.agent_plan WHEN 'starter' THEN 2 WHEN 'pro' THEN 3 WHEN 'business' THEN 5 ELSE 0 END
    WHEN NEW.host_type = 'company' THEN CASE NEW.host_plan WHEN 'starter' THEN 3 WHEN 'pro' THEN 5 WHEN 'business' THEN 10 ELSE 0 END
    ELSE CASE NEW.host_plan WHEN 'starter' THEN 1 WHEN 'pro' THEN 1 WHEN 'business' THEN 2 ELSE 0 END END;
  v_old := CASE
    WHEN OLD.host_type = 'agent' THEN CASE OLD.agent_plan WHEN 'starter' THEN 2 WHEN 'pro' THEN 3 WHEN 'business' THEN 5 ELSE 0 END
    WHEN OLD.host_type = 'company' THEN CASE OLD.host_plan WHEN 'starter' THEN 3 WHEN 'pro' THEN 5 WHEN 'business' THEN 10 ELSE 0 END
    ELSE CASE OLD.host_plan WHEN 'starter' THEN 1 WHEN 'pro' THEN 1 WHEN 'business' THEN 2 ELSE 0 END END;
  IF NEW.role = 'host' AND v_new > v_old THEN
    NEW.host_free_boosts_remaining := greatest(coalesce(NEW.host_free_boosts_remaining, 0), v_new);
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.users_plan_free_boost_topup() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER users_plan_free_boost_topup BEFORE UPDATE OF host_plan, agent_plan ON public.users
  FOR EACH ROW EXECUTE FUNCTION private.users_plan_free_boost_topup();

CREATE OR REPLACE FUNCTION private.listings_boost_cap()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_cap integer; v_live integer;
BEGIN
  IF auth.uid() IS NULL THEN RETURN NEW; END IF;                                   -- server (stripe-webhook): already paid
  IF NOT (coalesce(NEW.boost_active, false) AND NEW.boost_expires_at > now()) THEN RETURN NEW; END IF;
  IF coalesce(OLD.boost_active, false) AND OLD.boost_expires_at > now() THEN RETURN NEW; END IF;   -- extending a live boost
  v_cap := (private.host_boost_quota(NEW.host_id)).max_live;
  IF v_cap IS NULL OR v_cap < 0 THEN RETURN NEW; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('boost_cap:' || NEW.host_id::text, 0));
  SELECT count(*) INTO v_live FROM public.listings l
   WHERE l.host_id = NEW.host_id AND l.id <> NEW.id AND l.boost_active AND l.boost_expires_at > now();
  IF v_live >= v_cap THEN
    RAISE EXCEPTION 'Your plan allows % boosted listing(s) at a time. Wait for a boost to end or upgrade your plan.', v_cap USING errcode = 'P0001';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.listings_boost_cap() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER listings_boost_cap BEFORE UPDATE OF boost_active, boost_expires_at ON public.listings
  FOR EACH ROW EXECUTE FUNCTION private.listings_boost_cap();

SELECT private.grant_monthly_free_boosts();
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'grant-monthly-free-boosts') THEN PERFORM cron.unschedule('grant-monthly-free-boosts'); END IF;
  PERFORM cron.schedule('grant-monthly-free-boosts', '5 5 1 * *', $c$select private.grant_monthly_free_boosts()$c$);
END $$;

COMMIT;
