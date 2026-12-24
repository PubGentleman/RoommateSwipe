-- Cleanup 1224: three small DB gaps (owner approved Dec 24 2026).

-- 1. private.glm_trg_profiles: also fire when only budget_no_limit changes.
--    Trigger definition only; function private.glm_trg_profiles() is unchanged.
drop trigger if exists glm_refresh_on_profiles on public.profiles;
create trigger glm_refresh_on_profiles
  after update of budget_per_person_max, preferred_trains, apartment_prefs_complete, budget_no_limit
  on public.profiles
  for each row execute function private.glm_trg_profiles();

-- 2. public.profiles.instagram_connected_at (026_instagram_photos.sql: timestamptz, nullable, no default).
--    Written by instagram-oauth with the service role. SELECT-only for authenticated, matching instagram_verified,
--    so clients cannot forge it.
alter table public.profiles
  add column if not exists instagram_connected_at timestamptz;
grant select (instagram_connected_at) on public.profiles to authenticated;

-- 3. public.increment_listing_invites(p_listing_id uuid) (041_increment_pipeline_invites.sql).
--    Called by company-auto-invite with the service role. Not executable by anon/authenticated.
create or replace function public.increment_listing_invites(p_listing_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.listing_fill_pipeline
  set
    total_invites_sent = total_invites_sent + 1,
    last_updated = now()
  where listing_id = p_listing_id;
end;
$$;
revoke all on function public.increment_listing_invites(uuid) from public, anon, authenticated;
grant execute on function public.increment_listing_invites(uuid) to service_role;
