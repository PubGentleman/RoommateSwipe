-- P0 fix: listing inquiry. Remember which listing a renter inquired about (nullable, additive).
alter table public.matches add column if not exists listing_id uuid references public.listings(id) on delete set null;
create index if not exists idx_matches_listing_id on public.matches (listing_id) where listing_id is not null;
