-- ROLLBACK for 37_users_gender_private.sql: restores the previous state (signed-in users can read users.gender; anon never could).
grant select (gender) on public.users to authenticated;
