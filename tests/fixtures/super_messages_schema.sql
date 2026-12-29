
-- Minimal auth + prerequisite tables mirroring production schema for local PG17 testing
CREATE SCHEMA IF NOT EXISTS auth;
CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN CREATE ROLE service_role NOLOGIN; END IF;
END $$;

CREATE TABLE public.app_feature_flags (
  key text PRIMARY KEY,
  category text NOT NULL CHECK (category IN ('kill_switch','monetization','beta_rule','ui_banner')),
  value_type text NOT NULL CHECK (value_type IN ('boolean','integer','text','json')),
  value jsonb NOT NULL,
  label text NOT NULL,
  description text NOT NULL DEFAULT '',
  high_risk boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid
);

CREATE TABLE public.users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text,
  role text DEFAULT 'renter',
  full_name text,
  first_name text,
  last_name text,
  display_name text,
  avatar_url text,
  neighborhood text,
  city text,
  move_in_timeline text,
  host_plan text,
  agent_plan text,
  account_restricted boolean DEFAULT false,
  status text DEFAULT 'active',
  is_deleted boolean DEFAULT false,
  created_at timestamptz DEFAULT now() - interval '10 days',
  updated_at timestamptz DEFAULT now()
);

CREATE TABLE public.groups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  is_archived boolean DEFAULT false,
  is_visible_to_hosts boolean DEFAULT false
);

CREATE TABLE public.group_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid REFERENCES public.groups(id),
  user_id uuid REFERENCES public.users(id),
  status text DEFAULT 'active'
);

CREATE TABLE public.listings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  host_id uuid REFERENCES public.users(id),
  assigned_agent_id uuid,
  title text,
  rent integer,
  price integer,
  neighborhood text,
  city text,
  photos text[],
  is_archived boolean DEFAULT false
);

CREATE TABLE public.matches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id_1 uuid NOT NULL,
  user_id_2 uuid NOT NULL,
  match_type text DEFAULT 'mutual' CHECK (match_type IN ('mutual','super_interest','cold','support')),
  status text DEFAULT 'pending' CHECK (status IN ('pending','matched','rejected')),
  listing_id uuid,
  created_at timestamptz DEFAULT now(),
  UNIQUE (user_id_1, user_id_2)
);

CREATE TABLE public.messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id uuid REFERENCES public.matches(id),
  sender_id uuid REFERENCES public.users(id),
  content text,
  message_type text,
  metadata jsonb,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES public.users(id),
  type text NOT NULL,
  title text NOT NULL,
  body text,
  data jsonb,
  read boolean DEFAULT false,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE public.blocked_users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  blocker_id uuid NOT NULL,
  blocked_id uuid NOT NULL,
  created_at timestamptz DEFAULT now(),
  UNIQUE (blocker_id, blocked_id)
);

CREATE TABLE public.reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id uuid NOT NULL,
  reported_id uuid NOT NULL,
  reported_type text DEFAULT 'user' CHECK (reported_type IN ('user','listing','group')),
  reason text NOT NULL,
  details text,
  status text DEFAULT 'pending' CHECK (status IN ('pending','reviewed','resolved','dismissed')),
  severity text DEFAULT 'low' CHECK (severity IN ('low','medium','high','critical')),
  created_at timestamptz DEFAULT now()
);

CREATE TABLE public.subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES public.users(id),
  plan text,
  status text,
  current_period_end timestamptz,
  updated_at timestamptz DEFAULT now()
);

CREATE TABLE public.host_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES public.users(id),
  plan text,
  status text,
  expires_at timestamptz,
  updated_at timestamptz DEFAULT now()
);

CREATE TABLE public.interest_cards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_id uuid,
  recipient_id uuid,
  listing_id uuid,
  action text
);

CREATE TABLE public.listing_room_interests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid,
  listing_id uuid
);

CREATE TABLE public.listing_interactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid,
  listing_id uuid,
  action text
);

CREATE TABLE public.super_interest_balances (
  user_id uuid PRIMARY KEY,
  paid_credits integer DEFAULT 0
);
