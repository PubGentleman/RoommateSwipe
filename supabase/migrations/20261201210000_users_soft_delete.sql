-- P0 fix: account deletion. The app (AuthContext.softDeleteAccount / recovery) uses users.is_deleted and
-- users.deleted_at, which did not exist live. Additive only. Not added to the public column lists on purpose
-- (other users must not read them); the owner reads them through get_my_user().
alter table public.users add column if not exists is_deleted boolean not null default false;
alter table public.users add column if not exists deleted_at timestamptz;
create index if not exists users_pending_deletion_idx on public.users (deleted_at) where is_deleted;
