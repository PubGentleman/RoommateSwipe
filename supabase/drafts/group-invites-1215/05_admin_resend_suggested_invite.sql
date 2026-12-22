-- group-invites-1215 / 05: admin "Send again" for an invite that came from an approved member suggestion.
-- Problem: invite_to_group requires the admin to have matched / chatted with the invitee. When the invite came from a member's
-- suggestion, the admin often has no 1:1 chat with that renter, so "Send again" (after a decline, cancel or expiry) failed with
-- "You can only add renters you have matched or chatted with."
-- Fix (additive, same signature): the connection check is also satisfied when this group already sent this renter an invite that
-- came from an approved suggestion. The card is re-posted in the suggester's 1:1 chat with the invitee (where the first card is).
-- Everything else is unchanged.
create or replace function public.invite_to_group(p_group_id uuid, p_invitee_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); v_suggester uuid; v_card_sender uuid;
begin
  if v_uid is null then raise exception 'Not authenticated' using errcode = '28000'; end if;
  if p_invitee_id is null or p_invitee_id = v_uid then raise exception 'You cannot invite yourself.'; end if;
  if private.is_restricted(v_uid) and not private.is_staff(v_uid) then raise exception 'This account is paused.' using errcode = '42501'; end if;
  if not public.is_group_admin(p_group_id) then
    raise exception 'Only the group admin can add people. Suggest them to the admin instead.' using errcode = '42501';
  end if;
  v_card_sender := v_uid;
  if private.renter_dm_match(v_uid, p_invitee_id) is null then
    select s.suggester_id into v_suggester
      from public.group_member_suggestions s
      join public.group_invites i on i.id = s.invite_id
     where s.group_id = p_group_id and s.invitee_id = p_invitee_id and s.status = 'approved'
       and i.group_id = p_group_id and i.invitee_id = p_invitee_id
     order by s.decided_at desc nulls last
     limit 1;
    if v_suggester is null then
      raise exception 'You can only add renters you have matched or chatted with.' using errcode = '42501';
    end if;
    if private.renter_dm_match(v_suggester, p_invitee_id) is not null then v_card_sender := v_suggester; end if;
  end if;
  return private.gi_send_invite(p_group_id, v_uid, p_invitee_id, v_card_sender);
end $$;
revoke all on function public.invite_to_group(uuid, uuid) from public, anon;
grant execute on function public.invite_to_group(uuid, uuid) to authenticated;
