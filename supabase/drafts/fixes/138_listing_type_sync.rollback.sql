-- Rollback for draft 138.
drop trigger if exists listings_type_sync on public.listings;
drop function if exists public.listings_sync_listing_type();
-- Restore the one row the backfill changed (value before draft 138):
update public.listings set listing_type = 'room' where id = 'ee767b24-2ec3-48c3-baa2-8209941273da';
