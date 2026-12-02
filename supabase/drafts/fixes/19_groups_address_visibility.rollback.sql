-- 19_groups_address_visibility.rollback.sql: removes the restrictive policy; groups visibility returns to exactly what it is today. No data touched.
drop policy if exists groups_address_visibility on public.groups;
