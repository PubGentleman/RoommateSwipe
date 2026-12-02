-- Rollback for 15_birthday_required_and_age_check.sql (DRAFT, not applied).
-- Flags already set by submit_my_birthday are data, not schema; they stay (clear them only on purpose):
--   update public.users set account_restricted = false, restricted_reason = null where restricted_reason = 'under_18';
drop trigger if exists users_enforce_birthday on public.users;
drop function if exists public.enforce_birthday_rules();
drop function if exists public.submit_my_birthday(date);
