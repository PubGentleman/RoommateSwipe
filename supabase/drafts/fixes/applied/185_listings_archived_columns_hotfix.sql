-- HOTFIX applied live Dec 14 2026 ~8:02 PM ET by CTO.
-- Wave 1 app code filters/updates listings.is_archived + archived_at, but the columns never existed,
-- so countActiveListings() errored -> "Unable to verify plan" blocked every new listing; archive/restore also failed.
alter table public.listings add column if not exists is_archived boolean not null default false,
  add column if not exists archived_at timestamptz;
notify pgrst, 'reload schema';
