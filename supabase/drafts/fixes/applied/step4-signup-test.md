# Real sign-up test, Wed Dec 2, 2026 ET (preview build's Supabase project lnjupgvvsbdooomvdjho, public signup endpoint, anon key not printed)
Email auto-confirm is ON in this project (`mailer_autoconfirm: true`), so a sign-up returns a session immediately; no mail is sent or needed. Emails were `cto-test-adult-<epoch>@example.invalid` and `cto-test-minor-<epoch>@example.invalid` (cannot receive mail); password random, never printed or stored.
## (a) adult: HTTP 200
auth.users row (confirmed) + public.users row `first_name=Test last_name=Adult birthday=1990-05-17 role=renter onboarding_step=profile` + subscriptions (basic / active) + usage_tracking. Counts went to 396/394/241/394/394.
## (b) under 18 (birthday 17 years ago): HTTP 500 `{"code":"P0001","message":"You must be at least 18 years old to create an account"}`
No auth.users / public.users / subscriptions / usage_tracking rows created. GoTrue passes the trigger message through to the client, so the UI can show it as is.
## Cleanup
Deleted the adult through `auth.users` (cascade), then scanned every public and auth table for the user id and for the test e-mail pattern: 0 leftovers. Final counts: auth.users 395, users 393, profiles 241, subscriptions 393, usage_tracking 393, listings 1; notifications 108; no `cto-test-%` rows.
No `permission denied for function` error occurred, so 07 was NOT rolled back. Social login not tested.
