-- Follow-up: license status values must satisfy users_license_verification_status_check (no 'not_found').
create or replace function public.set_my_host_setup(
  p_role text default null,
  p_host_type text default null,
  p_lock boolean default false,
  p_change_requested boolean default null,
  p_license_status text default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  u public.users;
  v_email text;
  v_domain text;
  v_in_grace boolean;
  v_type_changes boolean;
begin
  if v_uid is null then raise exception 'Not authenticated' using errcode = '28000'; end if;
  select * into u from public.users x where x.id = v_uid for update;
  if u.id is null then raise exception 'Finish setting up your account first.'; end if;
  if coalesce(u.is_deleted, false) then raise exception 'This account is scheduled for removal.'; end if;
  if u.role is null or u.role not in ('renter', 'host', 'agent', 'company') then
    raise exception 'This account type cannot be changed here.';
  end if;
  if p_role is not null and p_role <> u.role and p_role not in ('renter', 'host') then
    raise exception 'Invalid account type.';
  end if;
  if p_host_type is not null and p_host_type not in ('individual', 'company', 'agent') then
    raise exception 'Invalid host type.';
  end if;
  if p_license_status is not null and p_license_status not in ('pending', 'manual_review') then
    raise exception 'Invalid license status.';
  end if;

  v_in_grace := u.host_type_locked_at is null or u.host_type_locked_at > now() - interval '24 hours';
  v_type_changes := p_host_type is not null and p_host_type is distinct from u.host_type;
  if v_type_changes then
    if u.host_type is not null and not v_in_grace then
      raise exception 'Your host type is locked. Contact support to change it.';
    end if;
    if p_host_type in ('agent', 'company') then
      select au.email into v_email from auth.users au where au.id = v_uid;
      v_email := lower(btrim(coalesce(v_email, '')));
      v_domain := split_part(v_email, '@', 2);
      if not exists (select 1 from public.whitelisted_emails w where lower(btrim(w.email)) = v_email)
         and exists (select 1 from public.blocked_email_domains b where b.domain = v_domain) then
        raise exception 'Agent and company accounts require a business email address.';
      end if;
    end if;
  end if;

  update public.users set
    role = coalesce(p_role, role),
    host_type = coalesce(p_host_type, host_type),
    host_type_locked_at = case
      when p_lock and (host_type_locked_at is null or v_in_grace or v_type_changes) then now()
      else host_type_locked_at end,
    host_type_change_requested = coalesce(p_change_requested, host_type_change_requested),
    license_verification_status = case
      when p_license_status is not null and coalesce(license_verification_status, '') <> 'verified' then p_license_status
      else license_verification_status end
  where id = v_uid;
end $$;
