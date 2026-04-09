-- Migration 108: Promotions & Promo Codes system
-- Supports single shared codes and bulk unique codes tied to promotions

CREATE TABLE IF NOT EXISTS public.promotions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  duration_months integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES public.users(id),
  expires_at timestamptz,
  is_active boolean NOT NULL DEFAULT true
);

CREATE TABLE IF NOT EXISTS public.promo_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  promotion_id uuid REFERENCES public.promotions(id) ON DELETE CASCADE,
  discount_type text NOT NULL DEFAULT 'subscription',
  discount_value integer NOT NULL DEFAULT 0,
  duration_months integer NOT NULL DEFAULT 1,
  max_uses integer NOT NULL DEFAULT 1,
  current_uses integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  expires_at timestamptz,
  assigned_to text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.promo_code_redemptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  promo_code_id uuid NOT NULL REFERENCES public.promo_codes(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.users(id),
  redeemed_at timestamptz NOT NULL DEFAULT now(),
  user_email text
);

ALTER TABLE public.promotions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.promo_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.promo_code_redemptions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can manage promotions" ON public.promotions
  FOR ALL USING (
    EXISTS (SELECT 1 FROM public.users WHERE id = auth.uid() AND role = 'admin')
  );

CREATE POLICY "Admins can manage promo codes" ON public.promo_codes
  FOR ALL USING (
    EXISTS (SELECT 1 FROM public.users WHERE id = auth.uid() AND role = 'admin')
  );

CREATE POLICY "Users can read promo codes by exact code lookup" ON public.promo_codes
  FOR SELECT USING (is_active = true);

CREATE POLICY "Admins can manage redemptions" ON public.promo_code_redemptions
  FOR ALL USING (
    EXISTS (SELECT 1 FROM public.users WHERE id = auth.uid() AND role = 'admin')
  );

CREATE POLICY "Users can insert own redemptions" ON public.promo_code_redemptions
  FOR INSERT WITH CHECK (user_id = auth.uid());

CREATE POLICY "Users can view own redemptions" ON public.promo_code_redemptions
  FOR SELECT USING (user_id = auth.uid());

ALTER TABLE public.promo_code_redemptions
  ADD CONSTRAINT unique_promo_code_user UNIQUE (promo_code_id, user_id);

CREATE INDEX idx_promo_codes_code ON public.promo_codes(code);
CREATE INDEX idx_promo_codes_promotion_id ON public.promo_codes(promotion_id);
CREATE INDEX idx_promo_code_redemptions_user ON public.promo_code_redemptions(user_id);
CREATE INDEX idx_promo_code_redemptions_code ON public.promo_code_redemptions(promo_code_id);
