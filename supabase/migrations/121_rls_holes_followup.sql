-- Close two RLS holes uncovered by post-103 audit:
--   * public.group_join_requests (created in 054)  — never had RLS enabled.
--   * public.data_export_cooldowns (created in 119) — never had RLS enabled.
--
-- Both were world-readable/writable through the public anon key.
-- This migration enables RLS and adds least-privilege policies that mirror
-- the patterns used in 103_security_hardening.sql.

-- ============================================================
-- 1. group_join_requests
-- ============================================================
ALTER TABLE IF EXISTS public.group_join_requests ENABLE ROW LEVEL SECURITY;

-- Requesters can see their own requests
DROP POLICY IF EXISTS "join_requests_select_requester" ON public.group_join_requests;
CREATE POLICY "join_requests_select_requester"
  ON public.group_join_requests FOR SELECT
  USING (auth.uid() = requester_id);

-- Pi-auto group members can see requests targeting their group
DROP POLICY IF EXISTS "join_requests_select_pi_member" ON public.group_join_requests;
CREATE POLICY "join_requests_select_pi_member"
  ON public.group_join_requests FOR SELECT
  USING (
    pi_auto_group_id IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM public.pi_auto_group_members m
      WHERE m.group_id = group_join_requests.pi_auto_group_id
        AND m.user_id = auth.uid()
    )
  );

-- Preformed group members can see requests targeting their group
DROP POLICY IF EXISTS "join_requests_select_preformed_member" ON public.group_join_requests;
CREATE POLICY "join_requests_select_preformed_member"
  ON public.group_join_requests FOR SELECT
  USING (
    preformed_group_id IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM public.preformed_group_members m
      WHERE m.preformed_group_id = group_join_requests.preformed_group_id
        AND m.user_id = auth.uid()
        AND m.status = 'joined'
    )
  );

-- Authenticated users can insert requests on their own behalf
DROP POLICY IF EXISTS "join_requests_insert_self" ON public.group_join_requests;
CREATE POLICY "join_requests_insert_self"
  ON public.group_join_requests FOR INSERT
  WITH CHECK (auth.uid() = requester_id);

-- Requesters can withdraw (UPDATE) or DELETE their own pending requests.
-- Decisions (approve/decline) are made through SECURITY DEFINER RPCs that
-- already validate group membership server-side, so member updates do not
-- need a permissive UPDATE policy here.
DROP POLICY IF EXISTS "join_requests_update_requester" ON public.group_join_requests;
CREATE POLICY "join_requests_update_requester"
  ON public.group_join_requests FOR UPDATE
  USING (auth.uid() = requester_id)
  WITH CHECK (auth.uid() = requester_id);

DROP POLICY IF EXISTS "join_requests_delete_requester" ON public.group_join_requests;
CREATE POLICY "join_requests_delete_requester"
  ON public.group_join_requests FOR DELETE
  USING (auth.uid() = requester_id);

-- Service role bypass for Edge Functions / cron.
DROP POLICY IF EXISTS "join_requests_service_role" ON public.group_join_requests;
CREATE POLICY "join_requests_service_role"
  ON public.group_join_requests FOR ALL
  USING (auth.jwt() ->> 'role' = 'service_role')
  WITH CHECK (auth.jwt() ->> 'role' = 'service_role');


-- ============================================================
-- 2. data_export_cooldowns
-- ============================================================
ALTER TABLE IF EXISTS public.data_export_cooldowns ENABLE ROW LEVEL SECURITY;

-- Users can read their own cooldown row to know when the next export is allowed.
DROP POLICY IF EXISTS "data_export_cooldowns_select_own" ON public.data_export_cooldowns;
CREATE POLICY "data_export_cooldowns_select_own"
  ON public.data_export_cooldowns FOR SELECT
  USING (auth.uid() = user_id);

-- All writes happen through the export Edge Function (service role).
-- No client INSERT / UPDATE / DELETE policy is intentionally defined.
DROP POLICY IF EXISTS "data_export_cooldowns_service_role" ON public.data_export_cooldowns;
CREATE POLICY "data_export_cooldowns_service_role"
  ON public.data_export_cooldowns FOR ALL
  USING (auth.jwt() ->> 'role' = 'service_role')
  WITH CHECK (auth.jwt() ->> 'role' = 'service_role');
