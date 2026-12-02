-- Listing-inquiry groups remember the renter group they were created for (used by create_listing_inquiry_group).
-- Additive. Rollback: alter table public.groups drop column if exists source_group_id;
alter table public.groups add column if not exists source_group_id uuid references public.groups(id) on delete set null;
create index if not exists idx_groups_source_group on public.groups (source_group_id) where source_group_id is not null;
