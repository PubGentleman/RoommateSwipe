-- Rollback for draft 191 (host roommate profile). PROPOSED, NOT APPLIED. Restores the Dec 14 2026 live definitions.
-- Set HOST_ROOMMATE_PROFILE_ENABLED back to false (and redeploy the four Edge Functions) BEFORE running this, or the deck query
-- will reference a missing column.
begin;

CREATE OR REPLACE FUNCTION public.filter_roommate_candidates(p_candidate_ids uuid[], p_group_id uuid DEFAULT NULL::uuid, p_viewer_pref text DEFAULT NULL::text)
 RETURNS SETOF uuid
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  me uuid := (select auth.uid());
begin
  if me is null or p_candidate_ids is null or cardinality(p_candidate_ids) = 0 then
    return;
  end if;
  if cardinality(p_candidate_ids) > 200 then
    raise exception 'too_many_candidates' using errcode = '22023';
  end if;
  if p_group_id is not null and not exists (
    select 1 from public.group_members gm where gm.group_id = p_group_id and gm.user_id = me and gm.status = 'active'
  ) then
    return;
  end if;

  return query
  with member_ids as (
    select me as id
    union
    select gm.user_id from public.group_members gm
     where p_group_id is not null and gm.group_id = p_group_id and gm.status = 'active'
  ),
  m as (
    select u.id,
           private.norm_self_gender(u.gender) as g,
           case when u.id = me and p_viewer_pref is not null then private.norm_gender_pref(p_viewer_pref) <> 'any'
                else coalesce(p.gender_filter_opt_in, private.norm_gender_pref(p.household_gender_preference) <> 'any') end as opt,
           case when u.id = me and p_viewer_pref is not null then private.norm_gender_pref(p_viewer_pref)
                else private.norm_gender_pref(p.household_gender_preference) end as pref
      from member_ids mi
      join public.users u on u.id = mi.id
      left join public.profiles p on p.user_id = u.id
  ),
  c as (
    select u.id,
           private.norm_self_gender(u.gender) as g,
           coalesce(p.gender_filter_opt_in, private.norm_gender_pref(p.household_gender_preference) <> 'any') as opt,
           private.norm_gender_pref(p.household_gender_preference) as pref
      from public.users u
      left join public.profiles p on p.user_id = u.id
     where u.id = any (p_candidate_ids)
       and u.id <> me
       and not exists (select 1 from member_ids mi where mi.id = u.id)
       and u.role = 'renter'
       and not coalesce(u.is_deleted, false)
       and not coalesce(u.account_restricted, false)
  )
  select c.id
    from c
   where not exists (
     select 1 from m where not private.roommate_pair_gender_ok(m.opt, m.pref, m.g, c.opt, c.pref, c.g)
   );
end;
$function$;

CREATE OR REPLACE FUNCTION public.roommate_pet_flags(p_candidate_ids uuid[])
 RETURNS TABLE(user_id uuid, pet_allergy boolean, service_animal boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select p.user_id, p.pet_allergy, p.has_service_animal as service_animal
    from public.profiles p
    join public.users u on u.id = p.user_id
    join public.users me on me.id = (select auth.uid())
   where p.user_id = any (p_candidate_ids[1:300])
     and p.user_id <> (select auth.uid())
     and me.role = 'renter'
     and u.role = 'renter'
     and not private.is_restricted(p.user_id)
     and (p.pet_allergy is not null or p.has_service_animal is not null)
$function$;

drop function if exists public.set_my_roommate_profile_visible(boolean);
drop function if exists private.is_roommate_candidate(text, boolean);
drop index if exists public.users_host_roommate_visible_idx;
alter table public.users drop column if exists roommate_profile_visible;

commit;
