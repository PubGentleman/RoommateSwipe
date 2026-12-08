-- ROLLBACK for 89_gender_privacy_users_and_roommate_preference.sql: restores the previous state
-- (signed-in users can read users.gender and the two profiles roommate-preference columns; anon never could).
grant select (gender) on public.users to authenticated;
grant select (household_gender_preference, gender_filter_opt_in) on public.profiles to authenticated;
