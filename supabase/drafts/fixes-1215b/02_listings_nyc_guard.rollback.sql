-- Rollback fixes-1215b 02. Data written while it was on (published_at stamps, NYC-only rows) is left as is.
drop trigger if exists listings_set_published_at on public.listings;
drop function if exists private.listings_set_published_at();
drop trigger if exists listings_nyc_guard on public.listings;
drop function if exists private.listings_nyc_guard();
drop function if exists public.is_nyc_zip(text);
