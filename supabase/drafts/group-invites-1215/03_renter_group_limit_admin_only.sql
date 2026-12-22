-- group-invites-1215 / 03: renter group limit counts only groups the renter RUNS (admin), never memberships.
-- Errol (Dec 15 2026): Plus can create/admin 1 group and join any number as a member; Elite unlimited.
-- Only active when app_config renter_paywall_enabled is true (OFF today). Joining / accepting an invite as a member is never
-- blocked by the limit (the plan requirement itself still applies when the paywall is on).
CREATE OR REPLACE FUNCTION private.renter_paywall_group_members()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_tier text; v_active int;
begin
  if not private.renter_paywall_on() then return new; end if;
  if coalesce(new.is_host, false) or not private.is_roommate_group(new.group_id) then return new; end if;
  perform private.assert_renter_plan(new.user_id, 'Roommate groups');
  if coalesce(new.role, 'member') <> 'admin' then return new; end if;
  v_tier := private.renter_tier(new.user_id);
  if v_tier = 'plus' then
    select count(*) into v_active
      from public.group_members gm
     where gm.user_id = new.user_id and gm.group_id <> new.group_id
       and coalesce(gm.status, 'active') = 'active'
       and gm.role = 'admin'
       and private.is_roommate_group(gm.group_id);
    if v_active >= 1 then
      raise exception 'rhome_renter_group_limit: Rhome Plus includes 1 group you run. You can still join any number of groups. Elite has no limit.'
        using errcode = 'P0001', hint = 'rhome_renter_group_limit';
    end if;
  end if;
  return new;
end $function$;
