-- Rollback for 16_display_name.sql (DRAFT, not applied). Roll the CLIENT back first: a build that selects display_name breaks without the column.
-- If the separate later migration that revokes last_name/full_name was applied, restore those grants first:
--   grant select (first_name, last_name, full_name) on public.users to authenticated;
drop trigger if exists users_sync_display_name on public.users;
drop function if exists public.users_sync_display_name();
drop function if exists public.compute_display_name(text, text, text);
alter table public.users drop column if exists display_name;   -- also drops the column grant
