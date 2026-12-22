-- rollback 05 (run before rollback 04; full order 05 -> 04 -> 03 -> 02 -> 01): restore invite_to_group exactly as 01 defined it.
create or replace function public.invite_to_group(p_group_id uuid, p_invitee_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'Not authenticated' using errcode = '28000'; end if;
  if p_invitee_id is null or p_invitee_id = v_uid then raise exception 'You cannot invite yourself.'; end if;
  if private.is_restricted(v_uid) and not private.is_staff(v_uid) then raise exception 'This account is paused.' using errcode = '42501'; end if;
  if not public.is_group_admin(p_group_id) then
    raise exception 'Only the group admin can add people. Suggest them to the admin instead.' using errcode = '42501';
  end if;
  if private.renter_dm_match(v_uid, p_invitee_id) is null then
    raise exception 'You can only add renters you have matched or chatted with.' using errcode = '42501';
  end if;
  return private.gi_send_invite(p_group_id, v_uid, p_invitee_id, v_uid);
end $$;
revoke all on function public.invite_to_group(uuid, uuid) from public, anon;
grant execute on function public.invite_to_group(uuid, uuid) to authenticated;
