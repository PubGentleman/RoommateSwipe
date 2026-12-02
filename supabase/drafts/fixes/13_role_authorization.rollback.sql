-- Rollback for DRAFT 13.
drop policy if exists listings_insert_host_role_only on public.listings;
drop policy if exists listings_update_host_role_only on public.listings;
drop policy if exists listings_delete_host_role_only on public.listings;
drop function if exists public.require_renter();
drop function if exists public.is_host_account();
drop function if exists public.current_app_role();
