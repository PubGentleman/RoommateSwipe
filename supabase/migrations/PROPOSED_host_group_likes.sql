-- PROPOSED MIGRATION (DO NOT APPLY WITHOUT APPROVAL)
-- Stores private host likes on renter groups scoped to ONE specific listing: (host_id, group_id, listing_id).
-- Spec: /home/box/shared/roommateswipe/host-groups-swipe-1229/HOST-GROUPS-SWIPE-SPEC.md
-- Rules:
--   1. A host Like is strictly private to the host (RLS allows only host_id = auth.uid()).
--   2. A Like applies to exactly one listing and is never copied across listings.
--   3. Mutual match + idempotent invite-to-apply happens ONLY when the group has also liked the exact same listing_id.

create table if not exists public.host_group_likes (
  id uuid primary key default gen_random_uuid(),
  host_id uuid not null references public.users(id) on delete cascade,
  group_id uuid not null references public.groups(id) on delete cascade,
  listing_id uuid not null references public.listings(id) on delete cascade,
  action text not null default 'like' check (action in ('like', 'pass')),
  invite_sent_at timestamptz null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (host_id, group_id, listing_id)
);

create index if not exists idx_host_group_likes_host on public.host_group_likes (host_id, created_at desc);
create index if not exists idx_host_group_likes_group_listing on public.host_group_likes (group_id, listing_id);

alter table public.host_group_likes enable row level security;

-- Strictly private to the host who created the row: groups cannot read host_group_likes.
create policy "Hosts can read own group likes"
  on public.host_group_likes for select
  using (auth.uid() = host_id);

create policy "Hosts can insert own group likes"
  on public.host_group_likes for insert
  with check (auth.uid() = host_id);

create policy "Hosts can update own group likes"
  on public.host_group_likes for update
  using (auth.uid() = host_id)
  with check (auth.uid() = host_id);

create policy "Hosts can delete own group likes"
  on public.host_group_likes for delete
  using (auth.uid() = host_id);
