-- saved_listings: per-user bookmarks of property listings.
-- Idempotent: safe to run when the table already exists in production.

CREATE TABLE IF NOT EXISTS saved_listings (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  listing_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, listing_id)
);

CREATE INDEX IF NOT EXISTS saved_listings_user_id_idx ON saved_listings (user_id);
CREATE INDEX IF NOT EXISTS saved_listings_listing_id_idx ON saved_listings (listing_id);

ALTER TABLE saved_listings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS saved_listings_select_own ON saved_listings;
CREATE POLICY saved_listings_select_own
  ON saved_listings FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS saved_listings_insert_own ON saved_listings;
CREATE POLICY saved_listings_insert_own
  ON saved_listings FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS saved_listings_delete_own ON saved_listings;
CREATE POLICY saved_listings_delete_own
  ON saved_listings FOR DELETE
  USING (auth.uid() = user_id);
