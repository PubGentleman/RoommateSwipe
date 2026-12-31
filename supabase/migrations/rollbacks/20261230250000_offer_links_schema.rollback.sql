-- Rollback for 20261230250000_offer_links_schema.sql
BEGIN;
DROP TABLE IF EXISTS public.offer_link_attempts;
DROP TABLE IF EXISTS public.offer_link_events;
DROP TABLE IF EXISTS public.user_plan_grants;
DROP TABLE IF EXISTS public.offer_link_redemptions;
DROP TABLE IF EXISTS public.offer_links;
DROP TABLE IF EXISTS public.offer_link_settings;

-- Restore legacy client privileges and the self-insert policy as they were on production (Dec 30, 2026).
GRANT INSERT, UPDATE, DELETE, TRUNCATE ON public.promo_code_redemptions TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE, TRUNCATE ON public.promo_codes TO authenticated;
GRANT INSERT, UPDATE, DELETE, TRUNCATE ON public.promotions TO anon, authenticated;
DROP POLICY IF EXISTS "Users can insert own redemptions" ON public.promo_code_redemptions;
CREATE POLICY "Users can insert own redemptions" ON public.promo_code_redemptions
  FOR INSERT TO public WITH CHECK (user_id = auth.uid());
COMMIT;
