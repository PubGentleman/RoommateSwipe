-- Design Batch 1 (Dec 28 2026): Area Spotlight host note + listing price history.
-- Additive only. Not applied to production yet.
-- Rollback: supabase/migrations/rollbacks/20261228060000_listing_area_spotlights_and_price_history.rollback.sql

CREATE TABLE IF NOT EXISTS public.listing_area_spotlights (
  listing_id uuid PRIMARY KEY REFERENCES public.listings(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'published' CHECK (status IN ('published', 'hidden')),
  neighborhood_label text CHECK (neighborhood_label IS NULL OR char_length(neighborhood_label) <= 80),
  writeup text CHECK (writeup IS NULL OR char_length(writeup) <= 700),
  host_note text CHECK (host_note IS NULL OR char_length(host_note) <= 280),
  host_note_visible boolean NOT NULL DEFAULT true,
  development text CHECK (development IS NULL OR char_length(development) <= 200),
  pois jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(pois) = 'array' AND pg_column_size(pois) <= 8192),
  host_edited_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.listing_area_spotlights ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.listing_area_spotlights FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.listing_area_spotlights TO authenticated;

DROP POLICY IF EXISTS listing_area_spotlights_host_select ON public.listing_area_spotlights;
CREATE POLICY listing_area_spotlights_host_select ON public.listing_area_spotlights
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.listings l WHERE l.id = listing_id AND l.host_id = (SELECT auth.uid())));

DROP POLICY IF EXISTS listing_area_spotlights_host_insert ON public.listing_area_spotlights;
CREATE POLICY listing_area_spotlights_host_insert ON public.listing_area_spotlights
  FOR INSERT TO authenticated
  WITH CHECK (public.is_host_account() AND EXISTS (SELECT 1 FROM public.listings l WHERE l.id = listing_id AND l.host_id = (SELECT auth.uid())));

DROP POLICY IF EXISTS listing_area_spotlights_host_update ON public.listing_area_spotlights;
CREATE POLICY listing_area_spotlights_host_update ON public.listing_area_spotlights
  FOR UPDATE TO authenticated
  USING (public.is_host_account() AND EXISTS (SELECT 1 FROM public.listings l WHERE l.id = listing_id AND l.host_id = (SELECT auth.uid())))
  WITH CHECK (EXISTS (SELECT 1 FROM public.listings l WHERE l.id = listing_id AND l.host_id = (SELECT auth.uid())));

DROP POLICY IF EXISTS listing_area_spotlights_host_delete ON public.listing_area_spotlights;
CREATE POLICY listing_area_spotlights_host_delete ON public.listing_area_spotlights
  FOR DELETE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.listings l WHERE l.id = listing_id AND l.host_id = (SELECT auth.uid())));

-- Renter read: only for live listings; a hidden spotlight reveals nothing but its status.
CREATE OR REPLACE FUNCTION public.get_listing_area_spotlight(p_listing_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT CASE
    WHEN s.status = 'hidden' THEN jsonb_build_object('status', 'hidden')
    ELSE jsonb_build_object(
      'status', 'published',
      'neighborhood_label', s.neighborhood_label,
      'writeup', s.writeup,
      'host_note', CASE WHEN s.host_note_visible THEN s.host_note END,
      'host_note_visible', s.host_note_visible,
      'development', s.development,
      'pois', s.pois,
      'host_edited_at', s.host_edited_at
    )
  END
  FROM public.listing_area_spotlights s
  JOIN public.listings l ON l.id = s.listing_id
  WHERE s.listing_id = p_listing_id
    AND l.is_active IS TRUE
    AND coalesce(l.is_paused, false) = false
    AND coalesce(l.is_rented, false) = false
    AND coalesce(l.is_archived, false) = false
    AND coalesce(l.auto_hidden, false) = false
    AND private.visible_unless_restricted(l.host_id);
$$;
REVOKE ALL ON FUNCTION public.get_listing_area_spotlight(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_listing_area_spotlight(uuid) TO anon, authenticated;

-- Listing's own rent history.
CREATE TABLE IF NOT EXISTS public.listing_price_history (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  listing_id uuid NOT NULL REFERENCES public.listings(id) ON DELETE CASCADE,
  rent integer NOT NULL CHECK (rent > 0),
  changed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS listing_price_history_listing_idx ON public.listing_price_history (listing_id, changed_at DESC);

ALTER TABLE public.listing_price_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.listing_price_history FROM anon, authenticated;
GRANT SELECT ON public.listing_price_history TO anon, authenticated;

DROP POLICY IF EXISTS listing_price_history_read ON public.listing_price_history;
CREATE POLICY listing_price_history_read ON public.listing_price_history
  FOR SELECT TO anon, authenticated
  USING (EXISTS (SELECT 1 FROM public.listings l WHERE l.id = listing_id));

CREATE OR REPLACE FUNCTION private.record_listing_price_history()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.rent IS NOT NULL AND NEW.rent > 0 AND (TG_OP = 'INSERT' OR NEW.rent IS DISTINCT FROM OLD.rent) THEN
    IF TG_OP = 'UPDATE' AND OLD.rent IS NOT NULL AND OLD.rent > 0
       AND NOT EXISTS (SELECT 1 FROM public.listing_price_history h WHERE h.listing_id = NEW.id) THEN
      INSERT INTO public.listing_price_history (listing_id, rent, changed_at) VALUES (NEW.id, OLD.rent, coalesce(OLD.created_at, now()));
    END IF;
    INSERT INTO public.listing_price_history (listing_id, rent) VALUES (NEW.id, NEW.rent);
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.record_listing_price_history() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS listings_record_price_history ON public.listings;
CREATE TRIGGER listings_record_price_history
  AFTER INSERT OR UPDATE OF rent ON public.listings
  FOR EACH ROW EXECUTE FUNCTION private.record_listing_price_history();
