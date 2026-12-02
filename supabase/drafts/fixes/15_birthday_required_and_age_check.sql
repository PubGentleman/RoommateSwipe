-- 15_birthday_required_and_age_check.sql
-- STATUS: DRAFT. NOT APPLIED. NEEDS REVIEW AND APPROVAL BEFORE APPLY (Elon approved the work Dec 2 2026 10:53 AM ET, local only).
-- HOLD (Elon, Dec 2 2026 11:08 AM ET): do not apply on its own. Apply it in the SAME WINDOW as the web deploy of the build that has the birthday
-- step, with 15_birthday_required_and_age_check.rollback.sql open and ready. Why the window matters: the new build gates EVERY account with no
-- birthday (all 296 non-staff accounts, e-mail included, not only social) and saves through submit_my_birthday(). If the build is live
-- before this file is applied, that RPC does not exist and those users cannot get past the birthday step. Under 18 only sets the restricted
-- state (account_restricted = true, restricted_reason = 'under_18'); nothing is deleted or wiped.
--
-- Why: social sign-ups (Google / Apple / Facebook) create public.users with NO birthday (and 161 older e-mail accounts have none either; the client now asks everyone once), and the 07 sign-up trigger only checks a
-- birthday that comes in sign-up metadata. Today (live data, Dec 2 2026): 135 social users have no birthday (44 Apple, 91 Google),
-- 161 e-mail users have none, nobody is under 18. And `authenticated` holds a column UPDATE grant on users.birthday, so any signed-in
-- client can set or change its own birthday to anything with one PATCH. This draft makes the server decide:
--   1. A trigger on public.users: when a CLIENT (JWT role authenticated/anon) writes birthday, it may be set only while it is NULL,
--      only to a real date that makes the person 18+, and can never be changed afterwards. Service role, SQL editor, and the
--      auth sign-up trigger (no JWT role) are not restricted. Writing the same value again is allowed (profile saves re-send it).
--   2. submit_my_birthday(date): the one call the app's birthday step uses. Under 18 -> the date is NOT saved, the account is flagged
--      (account_restricted = true, restricted_reason = 'under_18'), and every later call returns 'under_18' (so a minor cannot just
--      retry with a different date). Otherwise sets the birthday once.
-- How social sign-ups are handled: the account may be created (handle_auth_user_created is unchanged: no birthday metadata -> NULL),
-- but the app shows only the birthday step until it is set (client gate: utils/onboardingGate.needsBirthday).
-- Out of scope here (decide separately): (a) RLS predicates that block every table for a user with no birthday (server-side "cannot use
-- the app"): that would lock out the existing 135 social users until they enter one; (b) deleting under-18 accounts: this draft only
-- FLAGS them (see the optional, commented block at the end; purge timing is a counsel decision, see draft 10).
-- TESTED ONLY on TEMP copies of the logic inside an always-aborting block (15_birthday_required_and_age_check.test_always_aborts.sql: 19/19 ok, nothing
-- persisted, checked afterwards). The real trigger on public.users and the grants were NOT exercised.
-- Not changed: draft 07 (sign-up metadata check) stays as applied.
-- Apply order: SAME WINDOW as the web deploy (see HOLD above). An OLD build is unaffected by this file. Additive. Rollback: 15_birthday_required_and_age_check.rollback.sql.
-- Risk: LOW-MEDIUM. The trigger fires only on INSERT / UPDATE OF birthday. Test a profile save and a social sign-in right after applying.

-- Pre-apply checks (read only, run first):
--   select count(*) from public.users where birthday > (current_date - interval '18 years')::date;   -- expect 0
--   select count(*) from public.users where birthday is null;                                         -- 300ish: they are not touched

create or replace function public.enforce_birthday_rules()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
begin
  -- Only signed-in/anonymous API clients are restricted. service_role, the SQL editor and the auth sign-up trigger have no such JWT role.
  if coalesce(auth.role(), '') not in ('authenticated', 'anon') then
    return new;
  end if;

  if tg_op = 'UPDATE' then
    if new.birthday is not distinct from old.birthday then
      return new;                                   -- same value re-sent by a profile save: fine
    end if;
    if old.birthday is not null then
      raise exception 'Your date of birth cannot be changed. Contact support if it is wrong.' using errcode = 'P0001';
    end if;
  end if;

  if new.birthday is not null
     and (new.birthday > (current_date - interval '18 years')::date or new.birthday < date '1900-01-01') then
    raise exception 'You must be at least 18 years old to use Rhome.' using errcode = 'P0001';
  end if;
  return new;
end;
$function$;

drop trigger if exists users_enforce_birthday on public.users;
create trigger users_enforce_birthday
  before insert or update of birthday on public.users
  for each row execute function public.enforce_birthday_rules();

create or replace function public.submit_my_birthday(p_birthday date)
returns text
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_uid uuid := auth.uid();
  v_birthday date;
  v_restricted boolean;
  v_reason text;
begin
  if v_uid is null then
    raise exception 'Not signed in' using errcode = '28000';
  end if;

  select birthday, coalesce(account_restricted, false), restricted_reason
    into v_birthday, v_restricted, v_reason
    from public.users where id = v_uid for update;
  if not found then
    return 'invalid';
  end if;

  if v_restricted and v_reason = 'under_18' then
    return 'under_18';                              -- already flagged: no second try with another date
  end if;
  if v_birthday is not null then
    return 'already_set';
  end if;
  if p_birthday is null or p_birthday > current_date or p_birthday < date '1900-01-01' then
    return 'invalid';
  end if;

  if p_birthday > (current_date - interval '18 years')::date then
    -- Do not store the date. Flag the account (locked columns: only this function and staff can write them).
    update public.users set account_restricted = true, restricted_reason = 'under_18' where id = v_uid;
    return 'under_18';
  end if;

  update public.users set birthday = p_birthday where id = v_uid;
  return 'ok';
end;
$function$;

revoke all on function public.submit_my_birthday(date) from public, anon;
grant execute on function public.submit_my_birthday(date) to authenticated;
-- the trigger function is never called directly
revoke all on function public.enforce_birthday_rules() from public, anon, authenticated;

-- Optional, NOT part of this migration (counsel decides retention first, see 10_purge_deleted_accounts.sql):
--   flagged minors, for staff to review / delete:
--   select id, created_at from public.users where restricted_reason = 'under_18';
