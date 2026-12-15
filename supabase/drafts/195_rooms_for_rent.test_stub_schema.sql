-- Local stub of the live objects draft 195 touches (shapes copied from lnjupgvvsbdooomvdjho via read-only queries, Dec 15 2026).
-- Used only by scripts/test-draft-195.sh on a throwaway local Postgres 17 cluster. Never run against production.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
END $$;
CREATE SCHEMA IF NOT EXISTS auth;
CREATE TABLE IF NOT EXISTS auth.users (id uuid PRIMARY KEY);
CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
GRANT USAGE ON SCHEMA auth TO anon, authenticated;
GRANT EXECUTE ON FUNCTION auth.uid() TO anon, authenticated;
GRANT USAGE ON SCHEMA public TO anon, authenticated;

CREATE TABLE public.listings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  host_id uuid REFERENCES auth.users(id),
  title text, rent integer, bedrooms integer, room_type text, photos text[],
  host_lives_in boolean DEFAULT false, existing_roommates_count integer DEFAULT 0,
  rooms_available integer GENERATED ALWAYS AS ((bedrooms - CASE WHEN host_lives_in THEN 1 ELSE 0 END) - existing_roommates_count) STORED,
  is_active boolean DEFAULT true, is_paused boolean DEFAULT false, is_rented boolean DEFAULT false,
  deposit_mode text, security_deposit integer,
  CONSTRAINT listings_deposit_cap_check CHECK ((deposit_mode IS DISTINCT FROM 'amount') OR security_deposit IS NULL OR rent IS NULL OR security_deposit <= rent)
);
ALTER TABLE public.listings ENABLE ROW LEVEL SECURITY;
CREATE POLICY listings_select_public_active ON public.listings FOR SELECT
  USING (coalesce(is_active,false) AND NOT coalesce(is_rented,false) AND NOT coalesce(is_paused,false));
CREATE POLICY listings_select_own ON public.listings FOR SELECT USING (host_id = auth.uid());
CREATE POLICY listings_update_own ON public.listings FOR UPDATE USING (host_id = auth.uid()) WITH CHECK (host_id = auth.uid());
GRANT SELECT (id, title, rent, bedrooms, room_type, photos, rooms_available, is_active, is_paused, is_rented, host_id) ON public.listings TO anon;
GRANT SELECT, UPDATE ON public.listings TO authenticated;

CREATE TABLE public.preformed_groups (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text);
CREATE TABLE public.preformed_group_members (preformed_group_id uuid REFERENCES public.preformed_groups(id), user_id uuid, status text);
GRANT SELECT ON public.preformed_group_members TO authenticated;
