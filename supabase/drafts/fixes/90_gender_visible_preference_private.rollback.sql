-- ROLLBACK for 90_gender_visible_preference_private.sql: back to the draft 89 state (users.gender unreadable by clients; preferences private).
-- Roll the web back to 7527038b (commit 46aa2b3b) FIRST if it already selects gender, otherwise deck/profile queries get 42501.
revoke select (gender) on public.users from anon, authenticated;
