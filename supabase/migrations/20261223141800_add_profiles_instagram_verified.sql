-- Additive migration for Pass 6 QA fix (Dec 23 2026): matches 026_instagram_photos.sql
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS instagram_verified boolean DEFAULT false;
