-- Cleanup 1224b: private.glm_trg_profiles() also refreshes when ONLY budget_no_limit changes.
-- Adds one condition to the early-return guard. SECURITY DEFINER, search_path '', owner and ACL unchanged
-- (CREATE OR REPLACE keeps owner/privileges). Trigger glm_refresh_on_profiles already watches budget_no_limit.
create or replace function private.glm_trg_profiles()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare v_groups uuid[];
begin
  if new.budget_per_person_max is not distinct from old.budget_per_person_max
     and new.preferred_trains is not distinct from old.preferred_trains
     and new.apartment_prefs_complete is not distinct from old.apartment_prefs_complete
     and new.budget_no_limit is not distinct from old.budget_no_limit then
    return null;
  end if;
  select array_agg(distinct gm.group_id) into v_groups from public.group_members gm where gm.user_id = new.user_id;
  perform private.glm_refresh_safe(coalesce(v_groups, '{}'::uuid[]), null);
  return null;
end $function$;
