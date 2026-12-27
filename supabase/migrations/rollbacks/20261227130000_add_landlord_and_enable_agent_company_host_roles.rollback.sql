-- Rollback for 20261227130000_add_landlord_and_enable_agent_company_host_roles.sql
-- Restores the pre-change CHECK constraints and the exact previous public.set_my_host_setup (with the Dec 2 legal hold).
-- If any users/groups rows already have host_type = 'landlord', move them back first, e.g.:
--   update public.users  set host_type = 'individual' where host_type = 'landlord';
--   update public.groups set host_type = 'individual' where host_type = 'landlord';
-- otherwise re-adding the old CHECK will fail.

alter table public.users drop constraint if exists users_host_type_check;
alter table public.users add constraint users_host_type_check
  check (host_type = any (array['individual'::text, 'agent'::text, 'company'::text]));

alter table public.groups drop constraint if exists groups_host_type_check;
alter table public.groups add constraint groups_host_type_check
  check (host_type = any (array['individual'::text, 'company'::text, 'agent'::text]));

CREATE OR REPLACE FUNCTION public.set_my_host_setup(p_role text DEFAULT NULL::text, p_host_type text DEFAULT NULL::text, p_lock boolean DEFAULT false, p_change_requested boolean DEFAULT NULL::boolean, p_license_status text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  -- Agent and company accounts are not available yet (Legal hold, Dec 2 2026). The app hides them (AGENT_COMPANY_ENABLED = false); the server now says the same.
  if (p_role is not null and p_role in ('agent', 'company')) or (p_host_type is not null and p_host_type in ('agent', 'company')) then
    raise exception 'Agent and company accounts are not available yet.';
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
end $function$;
