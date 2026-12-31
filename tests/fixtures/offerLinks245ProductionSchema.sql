-- CTO-245 offer links: production-shaped additions for the local test database.
-- Load after tests/fixtures/sweep1230ProductionSchema.sql. Columns mirror lnjupgvvsbdooomvdjho (read Dec 30, 2026).
BEGIN;
CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

ALTER TABLE auth.users
  ADD COLUMN IF NOT EXISTS created_at timestamptz DEFAULT now(),
  ADD COLUMN IF NOT EXISTS email_confirmed_at timestamptz,
  ADD COLUMN IF NOT EXISTS phone_confirmed_at timestamptz,
  ADD COLUMN IF NOT EXISTS is_anonymous boolean DEFAULT false,
  ADD COLUMN IF NOT EXISTS deleted_at timestamptz,
  ADD COLUMN IF NOT EXISTS banned_until timestamptz;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS display_name text;
ALTER TABLE public.admin_users ADD COLUMN IF NOT EXISTS role text NOT NULL DEFAULT 'super_admin';

CREATE OR REPLACE FUNCTION private.has_admin_role(p_uid uuid, p_roles text[])
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $f$
  select exists (
    select 1 from public.admin_users a
    where a.user_id = p_uid
      and (case when a.role = 'admin' then 'super_admin' else a.role end) = any(p_roles)
  )
$f$;

CREATE TABLE IF NOT EXISTS public.renter_plan_subscriptions (
  user_id uuid PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  plan text NOT NULL CHECK (plan IN ('plus','elite')),
  status text NOT NULL,
  provider text,
  billing_cycle text,
  current_period_end timestamptz,
  cancel_at_period_end boolean DEFAULT false,
  stripe_customer_id text,
  stripe_subscription_id text,
  store_product_id text,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- Legacy promo tables, production columns, ACL and policies (Dec 30, 2026).
CREATE TABLE public.promotions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text, duration_months integer,
  created_at timestamptz DEFAULT now(), created_by uuid REFERENCES public.users(id),
  expires_at timestamptz, is_active boolean DEFAULT true);
CREATE TABLE public.promo_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), code text, promotion_id uuid REFERENCES public.promotions(id),
  discount_type text, discount_value integer, duration_months integer, max_uses integer, current_uses integer DEFAULT 0,
  is_active boolean DEFAULT true, expires_at timestamptz, assigned_to text, created_at timestamptz DEFAULT now());
CREATE TABLE public.promo_code_redemptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), promo_code_id uuid REFERENCES public.promo_codes(id) ON DELETE CASCADE,
  user_id uuid REFERENCES public.users(id), redeemed_at timestamptz DEFAULT now(), user_email text,
  CONSTRAINT unique_promo_code_user UNIQUE (promo_code_id, user_id));
ALTER TABLE public.promotions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.promo_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.promo_code_redemptions ENABLE ROW LEVEL SECURITY;
GRANT ALL ON public.promo_code_redemptions, public.promotions TO anon, authenticated, service_role;
GRANT ALL ON public.promo_codes TO authenticated, service_role;
CREATE POLICY "Admins can manage redemptions" ON public.promo_code_redemptions FOR ALL TO authenticated
  USING (private.has_admin_role((SELECT auth.uid()), ARRAY['super_admin'])) WITH CHECK (private.has_admin_role((SELECT auth.uid()), ARRAY['super_admin']));
CREATE POLICY "Users can insert own redemptions" ON public.promo_code_redemptions FOR INSERT TO public WITH CHECK (user_id = auth.uid());
CREATE POLICY "Users can view own redemptions" ON public.promo_code_redemptions FOR SELECT TO public USING (user_id = auth.uid());
CREATE POLICY "Admins can manage promo codes" ON public.promo_codes FOR ALL TO authenticated
  USING (private.has_admin_role((SELECT auth.uid()), ARRAY['super_admin'])) WITH CHECK (private.has_admin_role((SELECT auth.uid()), ARRAY['super_admin']));
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon, authenticated, service_role;
COMMIT;
