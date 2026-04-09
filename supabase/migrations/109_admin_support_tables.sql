-- Migration 109: Admin panel, support chat, moderation, feature flags
-- Adds tables: reports, app_config, notifications_log, photo_moderation
-- Adds columns: users.status, users.premium_until
-- Creates Rhome Support account
-- Adds RLS policies for all new tables

-- 1. Add missing columns to users table
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active';
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS premium_until timestamptz;

ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_status_check;
ALTER TABLE public.users ADD CONSTRAINT users_status_check
  CHECK (status IN ('active', 'suspended', 'banned'));

-- 2. Add support thread columns to matches table (used as chat threads)
ALTER TABLE public.matches ADD COLUMN IF NOT EXISTS is_support_thread boolean NOT NULL DEFAULT false;
ALTER TABLE public.matches ADD COLUMN IF NOT EXISTS support_status text NOT NULL DEFAULT 'open';
ALTER TABLE public.matches ADD COLUMN IF NOT EXISTS closed_at timestamptz;
ALTER TABLE public.matches ADD COLUMN IF NOT EXISTS closed_by uuid REFERENCES public.users(id);

ALTER TABLE public.matches DROP CONSTRAINT IF EXISTS matches_support_status_check;
ALTER TABLE public.matches ADD CONSTRAINT matches_support_status_check
  CHECK (support_status IN ('open', 'closed', 'archived'));

-- 3. Reports table
CREATE TABLE IF NOT EXISTS public.reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id uuid NOT NULL REFERENCES public.users(id),
  reported_user_id uuid REFERENCES public.users(id),
  reported_message_id uuid,
  reported_listing_id uuid,
  reason text NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  admin_notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  reviewed_by uuid REFERENCES public.users(id)
);

ALTER TABLE public.reports DROP CONSTRAINT IF EXISTS reports_status_check;
ALTER TABLE public.reports ADD CONSTRAINT reports_status_check
  CHECK (status IN ('pending', 'reviewed', 'dismissed', 'actioned'));

-- 4. App config (feature flags)
CREATE TABLE IF NOT EXISTS public.app_config (
  key text PRIMARY KEY,
  value boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES public.users(id)
);

-- 5. Notifications log
CREATE TABLE IF NOT EXISTS public.notifications_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  body text NOT NULL,
  target text NOT NULL DEFAULT 'all',
  target_users uuid[],
  deep_link text,
  scheduled_for timestamptz,
  sent_at timestamptz,
  created_by uuid REFERENCES public.users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.notifications_log DROP CONSTRAINT IF EXISTS notifications_log_target_check;
ALTER TABLE public.notifications_log ADD CONSTRAINT notifications_log_target_check
  CHECK (target IN ('all', 'free', 'premium', 'inactive', 'specific'));

-- 6. Photo moderation
CREATE TABLE IF NOT EXISTS public.photo_moderation (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.users(id),
  photo_url text NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  rejection_reason text,
  reviewed_by uuid REFERENCES public.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz
);

ALTER TABLE public.photo_moderation DROP CONSTRAINT IF EXISTS photo_moderation_status_check;
ALTER TABLE public.photo_moderation ADD CONSTRAINT photo_moderation_status_check
  CHECK (status IN ('pending', 'approved', 'rejected'));

-- 7. Enable RLS on all new tables
ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.photo_moderation ENABLE ROW LEVEL SECURITY;

-- 8. RLS policies — admin-only access
CREATE POLICY "Admins can manage reports" ON public.reports
  FOR ALL USING (
    EXISTS (SELECT 1 FROM public.users WHERE id = auth.uid() AND role = 'admin')
  );

CREATE POLICY "Users can create reports" ON public.reports
  FOR INSERT WITH CHECK (reporter_id = auth.uid());

CREATE POLICY "Admins can manage app_config" ON public.app_config
  FOR ALL USING (
    EXISTS (SELECT 1 FROM public.users WHERE id = auth.uid() AND role = 'admin')
  );

CREATE POLICY "Authenticated users can read app_config" ON public.app_config
  FOR SELECT USING (auth.role() = 'authenticated');

CREATE POLICY "Admins can manage notifications_log" ON public.notifications_log
  FOR ALL USING (
    EXISTS (SELECT 1 FROM public.users WHERE id = auth.uid() AND role = 'admin')
  );

CREATE POLICY "Admins can manage photo_moderation" ON public.photo_moderation
  FOR ALL USING (
    EXISTS (SELECT 1 FROM public.users WHERE id = auth.uid() AND role = 'admin')
  );

-- 9. Indexes
CREATE INDEX IF NOT EXISTS idx_reports_status ON public.reports(status);
CREATE INDEX IF NOT EXISTS idx_reports_reported_user ON public.reports(reported_user_id);
CREATE INDEX IF NOT EXISTS idx_reports_reporter ON public.reports(reporter_id);
CREATE INDEX IF NOT EXISTS idx_notifications_log_created ON public.notifications_log(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_photo_moderation_status ON public.photo_moderation(status);
CREATE INDEX IF NOT EXISTS idx_photo_moderation_user ON public.photo_moderation(user_id);
CREATE INDEX IF NOT EXISTS idx_matches_support ON public.matches(is_support_thread) WHERE is_support_thread = true;
CREATE INDEX IF NOT EXISTS idx_users_status ON public.users(status);
CREATE INDEX IF NOT EXISTS idx_users_premium_until ON public.users(premium_until) WHERE premium_until IS NOT NULL;

-- 10. Seed default app_config
INSERT INTO public.app_config (key, value, updated_at) VALUES
  ('groups_enabled', true, now()),
  ('super_interests_enabled', true, now()),
  ('maintenance_mode', false, now()),
  ('matching_enabled', true, now()),
  ('support_chat_enabled', true, now())
ON CONFLICT (key) DO NOTHING;

-- 11. Create Rhome Support account
-- Note: This must be done via Supabase Auth API to create a proper auth user.
-- The app will handle creating/finding the support thread dynamically.
-- We reserve UUID 00000000-0000-0000-0000-000000000001 for the support account.
-- Insert into users table if not exists (auth user must be created separately).
INSERT INTO public.users (id, email, full_name, role, onboarding_step, status, created_at, updated_at)
VALUES (
  '00000000-0000-0000-0000-000000000001',
  'support@rhomeapp.io',
  'Rhome Support',
  'support',
  'complete',
  'active',
  now(),
  now()
) ON CONFLICT (id) DO NOTHING;
