-- Rollback for draft 197 (per-state host listing terms). NOT APPLIED.
-- Removes the publish guard, the acceptance RPC, and both new tables. Existing listings are not changed.
begin;

drop trigger if exists trg_listings_state_terms_guard on public.listings;
drop function if exists public.enforce_state_listing_terms();
drop function if exists public.record_state_terms_acceptance(text, text);
drop table if exists public.user_state_terms_acceptances;
drop table if exists public.state_listing_terms_requirements;
drop function if exists public.normalize_us_state_code(text);

commit;
