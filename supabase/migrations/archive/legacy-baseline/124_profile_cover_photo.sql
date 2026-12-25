-- Add cover photo URL to profiles for the web profile header banner.
ALTER TABLE profiles
  ADD COLUMN IF NOT EXISTS cover_photo_url TEXT;
