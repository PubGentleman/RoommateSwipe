-- Draft 172 (Dec 7 2026): roommates can see each other's pet allergy and service/support animal flag (information; allergy also feeds the
-- "Pet conflict" check), but nobody else can. pet_allergy (draft 170) / has_service_animal (draft 160) are private columns, so the deck reads them here.
-- Only renter -> renter: a host (or any non-renter) gets nothing, a restricted account is skipped, and a caller can only ask about others.
create or replace function public.roommate_pet_flags(p_candidate_ids uuid[])
returns table(user_id uuid, pet_allergy boolean, service_animal boolean)
language sql
stable
security definer
set search_path to ''
as $$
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
$$;
revoke all on function public.roommate_pet_flags(uuid[]) from public, anon;
grant execute on function public.roommate_pet_flags(uuid[]) to authenticated;
