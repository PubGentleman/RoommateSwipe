-- Rollback for draft 73: restores the previous (self-grant) client access exactly as it was on Dec 7 2026.
BEGIN;
DROP TRIGGER IF EXISTS listings_boost_columns_guard ON public.listings;
DROP FUNCTION IF EXISTS public.listings_boost_columns_guard();
GRANT INSERT, UPDATE, DELETE ON public.auto_boost_schedules TO anon;
GRANT INSERT, UPDATE, DELETE ON public.boost_history TO anon, authenticated;
CREATE POLICY "Hosts can insert own boost history" ON public.boost_history FOR INSERT WITH CHECK (host_id = auth.uid());
GRANT INSERT, UPDATE, DELETE ON public.boosts TO anon, authenticated;
CREATE POLICY "Users can create boosts" ON public.boosts FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own boosts" ON public.boosts FOR UPDATE USING (auth.uid() = user_id);
COMMIT;
