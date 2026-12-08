-- Draft 97 (fix for live finding RM4, Dec 7 2026 ET; APPLIED ~9:00 PM ET as migration draft97_removed_member_invite_message): a member removed from a group who opens the old invite link saw
-- "Invalid invite code". remove_group_member rotates the group's code (B-1), so the old code no longer exists. Now:
--   * private.group_invite_codes_retired keeps rotated codes (trigger on group_invite_codes code changes).
--   * join_group_by_code: an unknown code that was retired says "You were removed from this group…" to a removed (banned)
--     user and "This invite link has expired…" to anyone else; a banned user with the CURRENT code is refused the same way.
-- Everything else in join_group_by_code is unchanged (copy of the live body). Rollback restores the live body
-- (97_pre_join_group_by_code.sql) and drops the trigger and table.
-- Rollback: 97_removed_member_invite_message.rollback.sql   Test: 97_removed_member_invite_message.test_always_aborts.sql
BEGIN;
CREATE TABLE IF NOT EXISTS private.group_invite_codes_retired (
  code text NOT NULL, group_id uuid NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
  retired_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (code, group_id));
REVOKE ALL ON private.group_invite_codes_retired FROM PUBLIC, anon, authenticated;
CREATE OR REPLACE FUNCTION private.group_invite_code_retire()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF OLD.code IS NOT NULL AND NEW.code IS DISTINCT FROM OLD.code THEN
    INSERT INTO private.group_invite_codes_retired (code, group_id) VALUES (upper(OLD.code), OLD.group_id) ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.group_invite_code_retire() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS group_invite_code_retire ON public.group_invite_codes;
CREATE TRIGGER group_invite_code_retire AFTER UPDATE OF code ON public.group_invite_codes
  FOR EACH ROW EXECUTE FUNCTION private.group_invite_code_retire();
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
  if v_gid is null then
    -- RM4: a code rotated when someone was removed (or by an admin) gets a clear message instead of "invalid".
    select r.group_id into v_gid from private.group_invite_codes_retired r where r.code = v_code order by r.retired_at desc limit 1;
    if v_gid is not null and exists (select 1 from public.group_member_bans b where b.group_id = v_gid and b.user_id = v_uid) then
      raise exception 'You were removed from this group, so this invite link no longer works for you.' using errcode = 'P0001';
    elsif v_gid is not null then
      raise exception 'This invite link has expired. Ask a group member for the new one.' using errcode = 'P0001';
    end if;
    raise exception 'Invalid invite code. Please check and try again.';
  end if;
  if not v_enabled then raise exception 'This invite link has been disabled.'; end if;
  select * into g from public.groups x where x.id = v_gid for update;
  if g.id is null or coalesce(g.is_archived, false) then raise exception 'This group is no longer available.'; end if;
  select m.status into v_status from public.group_members m where m.group_id = v_gid and m.user_id = v_uid;
  if v_status = 'active' then raise exception 'You are already in this group.'; end if;
  if exists (select 1 from public.group_member_bans b where b.group_id = v_gid and b.user_id = v_uid) then
    raise exception 'You were removed from this group, so this invite link no longer works for you.' using errcode = 'P0001';
  end if;
  select count(*) into v_count from public.group_members m where m.group_id = v_gid and m.status = 'active';
  if v_count >= coalesce(g.max_members, 4) then
    raise exception 'This group is full (% member limit).', coalesce(g.max_members, 4);
  end if;
  insert into public.group_members (group_id, user_id, role, status) values (v_gid, v_uid, 'member', 'active')
  on conflict (group_id, user_id) do update set status = 'active', role = 'member', joined_at = now();
  return jsonb_build_object('group_id', v_gid, 'group_name', g.name);
end $function$;
COMMIT;
