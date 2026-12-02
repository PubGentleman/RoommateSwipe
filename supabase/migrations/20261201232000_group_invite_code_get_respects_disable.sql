-- Follow-up 2: 'get' must not silently re-enable a code the admin disabled. Additive (replaces one function body).
create or replace function public.manage_group_invite_code(p_group_id uuid, p_action text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  r public.group_invite_codes;
  v_code text;
  v_try integer := 0;
begin
  if v_uid is null then raise exception 'Not authenticated' using errcode = '28000'; end if;
  if not public.is_group_admin(p_group_id) then raise exception 'Only group admins can manage the invite code.'; end if;
  if p_action not in ('get', 'regenerate', 'disable') then raise exception 'Unknown action.'; end if;
  select * into r from public.group_invite_codes c where c.group_id = p_group_id;
  if p_action = 'disable' then
    update public.group_invite_codes set enabled = false, updated_at = now() where group_id = p_group_id;
    return jsonb_build_object('code', null, 'enabled', false);
  end if;
  if p_action = 'get' and r.code is not null then
    -- A disabled code stays disabled until the admin explicitly regenerates it.
    return jsonb_build_object('code', case when r.enabled then r.code else null end, 'enabled', r.enabled);
  end if;
  loop
    v_try := v_try + 1;
    v_code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));
    begin
      insert into public.group_invite_codes (group_id, code, enabled, created_by)
      values (p_group_id, v_code, true, v_uid)
      on conflict (group_id) do update set code = excluded.code, enabled = true, updated_at = now();
      exit;
    exception when unique_violation then
      if v_try >= 5 then raise exception 'Could not create an invite code. Please try again.'; end if;
    end;
  end loop;
  return jsonb_build_object('code', v_code, 'enabled', true);
end $$;
