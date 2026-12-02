# Step 4 / draft 07 BEFORE (sign-up trigger: name + date of birth, under-18 backstop), Wed Dec 2, 2026 ET.
Authorized by the parent's steering message ("Errol said Go for 07", after 06 applied and verified with no rollback). Only 07; no real sign-up test.

## Live state (read-only audit)
- auth.users triggers: `check_agent_company_email` (BEFORE INSERT/UPDATE -> check_agent_company_email_domain, definer, search_path public; rejects agent/company sign-ups on blocked free-mail domains) and `on_auth_user_created` (AFTER INSERT -> public.handle_auth_user_created()).
- public.handle_auth_user_created(): SECURITY DEFINER, owner postgres, `search_path=""`, ACL postgres + service_role only (anon / authenticated / supabase_auth_admin have NO EXECUTE since step 2). Inserts public.users (id, email, full_name, role, onboarding_step, city, state, neighborhood); never sets first_name / last_name / birthday (columns exist, nullable; authenticated has column INSERT/UPDATE on them).
- Chain after that insert: public.users BEFORE triggers trg_generate_slug, trg_generate_referral_code (definer, no client EXECUTE needed), AFTER trigger on_user_created -> handle_new_user() (definer; subscriptions + usage_tracking rows). No net.http_* anywhere; pg_net queue 0.
- supabase_auth_admin (the role GoTrue runs sign-ups as) has USAGE on schema public but no INSERT on public.users and no EXECUTE on any function of the chain. That is fine: trigger-function EXECUTE is checked only at CREATE TRIGGER, not at fire time (proved in step 2 / draft 06 in aborting transactions), and the function body runs as its owner (postgres), who bypasses RLS.
- `create or replace` keeps the ACL and, because the draft repeats `set search_path to ''`, the config. Both are asserted in the tests (S6).
- Counts: auth.users 395, users 393, profiles 241, subscriptions 393, listings 1.

## Current function definition (exact; this is also the rollback body)
```sql
create or replace function public.handle_auth_user_created()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
begin
  insert into public.users (id, email, full_name, role, onboarding_step, city, state, neighborhood)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'full_name', ''),
    case when new.raw_user_meta_data->>'role' in ('renter', 'host')
         then new.raw_user_meta_data->>'role' else 'renter' end,
    'profile',
    coalesce(new.raw_user_meta_data->>'city', 'New York'),
    coalesce(new.raw_user_meta_data->>'state', 'NY'),
    coalesce(new.raw_user_meta_data->>'neighborhood', 'Williamsburg')
  );
  return new;
end;
$function$;
```

## Draft change (the only one): fixes/07_signup_name_birthday.sql
Adds optional metadata handling: birthday parsed (bad values ignored), under-18 -> `raise exception ... errcode P0001` (sign-up fails, GoTrue shows a generic "Database error saving new user"), first/last name trimmed to 80 chars, blank -> null; saved in public.users. No birthday (Google / Apple / old builds) behaves as before.

## Tests (always-aborting transaction, temporary auth.users fixtures inserted as the owner role; scripts in fixes/applied/tests/step4_07_*)
supabase_auth_admin cannot be impersonated from this connection (SET ROLE not permitted), so the real GoTrue role is not exercised; it is covered by the EXECUTE / trigger-fire reasoning above and is the first thing a real sign-up test must confirm.
- BASELINE (current live function): chain works end to end (users row with defaults, subscription + usage_tracking, referral code, slug, blocked-domain rejection). Gaps shown: first/last/birthday not stored (S2b FAIL), under-18 sign-up accepted (S3a, S3c FAIL, S3b 1|1).
- WITH DRAFT inside the transaction: 24/24 checks pass (no-metadata sign-up unchanged; name/birthday saved; 17y and "turns 18 tomorrow" rejected with P0001 and leave no auth.users/users row; turned-18-today and older allowed; garbage / empty birthday and blank names ignored; 200-char name truncated to 80; invalid role -> renter; Google-like metadata OK; blocked-domain agent rule still enforced; anon/authenticated still no EXECUTE; search_path still ''; no pg_net request).
- Nothing persisted: counts re-read below are unchanged.

## Exact rollback
`fixes/07_signup_name_birthday.rollback.sql` (the block above). Run it immediately if any real sign-up fails after apply.
