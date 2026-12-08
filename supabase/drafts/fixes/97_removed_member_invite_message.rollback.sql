-- Rollback for draft 97: restores the pre-97 join_group_by_code and drops the retired-code trigger and table.
BEGIN;
CREATE OR REPLACE FUNCTION public.join_group_by_code(p_code text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := (select auth.uid());
  v_code text := upper(btrim(coalesce(p_code, '')));
  v_gid uuid; v_enabled boolean; g public.groups; v_count integer; v_status text;
begin
  if v_uid is null then raise exception 'Not authenticated' using errcode = '28000'; end if;
  if char_length(v_code) < 4 or char_length(v_code) > 32 then
    raise exception 'Invalid invite code. Please check and try again.';
  end if;
  select c.group_id, c.enabled into v_gid, v_enabled from public.group_invite_codes c where c.code = v_code;
  if v_gid is null then raise exception 'Invalid invite code. Please check and try again.'; end if;
  if not v_enabled then raise exception 'This invite link has been disabled.'; end if;
  select * into g from public.groups x where x.id = v_gid for update;
  if g.id is null or coalesce(g.is_archived, false) then raise exception 'This group is no longer available.'; end if;
  select m.status into v_status from public.group_members m where m.group_id = v_gid and m.user_id = v_uid;
  if v_status = 'active' then raise exception 'You are already in this group.'; end if;
  select count(*) into v_count from public.group_members m where m.group_id = v_gid and m.status = 'active';
  if v_count >= coalesce(g.max_members, 4) then
    raise exception 'This group is full (% member limit).', coalesce(g.max_members, 4);
  end if;
  insert into public.group_members (group_id, user_id, role, status) values (v_gid, v_uid, 'member', 'active')
  on conflict (group_id, user_id) do update set status = 'active', role = 'member', joined_at = now();
  return jsonb_build_object('group_id', v_gid, 'group_name', g.name);
end $function$;
DROP TRIGGER IF EXISTS group_invite_code_retire ON public.group_invite_codes;
DROP FUNCTION IF EXISTS private.group_invite_code_retire();
DROP TABLE IF EXISTS private.group_invite_codes_retired;
COMMIT;
