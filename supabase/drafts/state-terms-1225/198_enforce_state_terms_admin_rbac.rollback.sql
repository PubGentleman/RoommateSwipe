-- Rollback for draft 198: restores legacy public.users.role staff exemption
-- in public.enforce_state_listing_terms() (exact draft 197 body).

create or replace function public.enforce_state_listing_terms()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_role text;
  v_state text;
  v_required text;
  v_new_live boolean;
  v_old_live boolean;
  v_claims text;
begin
  if coalesce(auth.role(), '') = 'service_role' then
    return new;
  end if;
  v_claims := nullif(current_setting('request.jwt.claims', true), '');
  if v_uid is null and v_claims is null and session_user in ('postgres', 'supabase_admin') then
    return new;
  end if;

  v_new_live := coalesce(new.is_active, true) and not coalesce(new.is_archived, false);
  if not v_new_live then
    return new;
  end if;

  if tg_op = 'UPDATE' then
    v_old_live := coalesce(old.is_active, true) and not coalesce(old.is_archived, false);
    if v_old_live
       and public.normalize_us_state_code(old.state) is not distinct from public.normalize_us_state_code(new.state) then
      return new;
    end if;
  end if;

  if v_uid is not null then
    select u.role into v_role from public.users u where u.id = v_uid;
    if v_role in ('admin', 'support') then
      return new;
    end if;
  end if;

  v_state := public.normalize_us_state_code(new.state);
  if v_state is null then
    return new;
  end if;

  select r.terms_version into v_required
    from public.state_listing_terms_requirements r
   where r.state_code = v_state and r.active;
  if v_required is null then
    return new;
  end if;

  if new.host_id is null or not exists (
    select 1 from public.user_state_terms_acceptances a
     where a.user_id = new.host_id
       and a.state_code = v_state
       and a.terms_version = v_required
  ) then
    raise exception 'state_terms_required'
      using errcode = 'P1970',
            detail = format('Accept the %s listing terms (version %s) before publishing.', v_state, v_required),
            hint = v_state;
  end if;

  return new;
end;
$$;

revoke all on function public.enforce_state_listing_terms() from public, anon, authenticated;
