-- Fix delete-account 500 blocker: private.glm_trg_users() referenced new.user_id
-- instead of new.id on public.users (which has primary key id, not user_id).
CREATE OR REPLACE FUNCTION private.glm_trg_users()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_groups uuid[]; v_listings uuid[];
begin
  if new.is_deleted is not distinct from old.is_deleted
     and new.account_restricted is not distinct from old.account_restricted then
    return null;
  end if;
  select array_agg(distinct gm.group_id) into v_groups from public.group_members gm where gm.user_id = new.id;
  select array_agg(distinct li.id) into v_listings from public.listings li where li.host_id = new.id;
  if v_groups is not null then perform private.glm_refresh_safe(v_groups, null); end if;
  if v_listings is not null then perform private.glm_refresh_safe(null, v_listings); end if;
  return null;
end $function$;
