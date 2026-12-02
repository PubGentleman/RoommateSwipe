-- 07_signup_name_birthday.sql  (DRAFT - not applied)
-- Feature: web sign-up now collects full name + date of birth (18+). Without this the values are only stored in auth metadata.
-- Changes handle_auth_user_created() (the AFTER INSERT trigger on auth.users):
--   * copies first_name / last_name / birthday into public.users when present in the sign-up metadata
--   * if a birthday is given and is under 18 -> raises, so the sign-up fails (server-side backstop for the form check)
--   * if NO birthday is given (Google/Apple sign-in, older app builds) -> behaves exactly like before
-- Everything else in the function is unchanged (same columns, same defaults, SECURITY DEFINER, search_path '').
-- Additive/idempotent: CREATE OR REPLACE. Rollback restores the previous body.
-- Risk: LOW-MEDIUM. This function runs on every sign-up; a bug here blocks sign-ups. Test with a throwaway email right after applying.

create or replace function public.handle_auth_user_created()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_birthday date;
  v_first text;
  v_last text;
begin
  -- optional metadata from the web sign-up form; bad values are ignored (never block sign-up on a typo in optional data)
  begin
    v_birthday := nullif(new.raw_user_meta_data->>'birthday', '')::date;
  exception when others then
    v_birthday := null;
  end;
  if v_birthday is not null and v_birthday > (current_date - interval '18 years')::date then
    raise exception 'You must be at least 18 years old to create an account' using errcode = 'P0001';
  end if;
  v_first := nullif(left(trim(coalesce(new.raw_user_meta_data->>'first_name', '')), 80), '');
  v_last  := nullif(left(trim(coalesce(new.raw_user_meta_data->>'last_name', '')), 80), '');

  insert into public.users (id, email, full_name, first_name, last_name, birthday, role, onboarding_step, city, state, neighborhood)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'full_name', ''),
    v_first,
    v_last,
    v_birthday,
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
