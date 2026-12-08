-- Rollback draft 150: removes the three read-only admin functions. No data is touched.
drop function if exists public.admin_list_addon_purchases(text, integer, integer);
drop function if exists public.admin_list_groups(text, integer, integer);
drop function if exists public.admin_list_host_invites(text, text, integer, integer);
