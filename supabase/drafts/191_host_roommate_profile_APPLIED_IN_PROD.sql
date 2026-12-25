-- STATUS CORRECTION (Dec 25 2026, CTO-120): this change IS LIVE in production (lnjupgvvsbdooomvdjho).
-- The older "NOT APPLIED" / "PROPOSED" wording below is historical. Do NOT re-run it against production.
-- See supabase/migrations/README.md.
-- Draft 191: host roommate profile ("Show my roommate profile" for hosts in renter mode). PROPOSED, NOT APPLIED.
-- Approved by Errol (Dec 14 2026, "yes"). LOCAL BUILD ONLY (branch host-roommate-profile-1214). Do NOT apply without the owner's go.
--
-- What it does
--   1. users.roommate_profile_visible boolean NOT NULL DEFAULT false: the host's opt-in. OFF for everyone on apply.
--   2. Readable by signed-in users (column SELECT only, so the deck's PostgREST filter can use it). NOT writable by clients:
--      authenticated gets no UPDATE on the column; the only writer is public.set_my_roommate_profile_visible (own row, hosts only).
--   3. private.is_roommate_candidate(role, visible): renter, or host with visible = true. One rule for every roommate RPC.
--   4. public.filter_roommate_candidates and public.roommate_pet_flags: the candidate (and pet-flag viewer) role check now uses (3),
--      so opted-in hosts pass the server-side roommate gender filter and pet check exactly like renters. Everything else in both
--      functions is the live definition as of Dec 14 2026 (pg_get_functiondef), unchanged.
--   5. Partial index for the deck's OR filter.
-- Turning it off (visible = false) removes the host from every roommate query at once: all of them filter on this column.
-- Rollback: 191_host_roommate_profile.rollback.sql
-- Ship order: apply this, then deploy calculate-match-scores, pi-auto-assemble, notify-new-matches, ai-match-assistant, and flip
-- HOST_ROOMMATE_PROFILE_ENABLED (supabase/functions/_shared/featureFlags.ts) to true in the same app release.

begin;

alter table public.users add column if not exists roommate_profile_visible boolean not null default false;
comment on column public.users.roommate_profile_visible is
  'Host opted into roommate matching ("Show my roommate profile", draft 191). Only meaningful for role = host. Written only by set_my_roommate_profile_visible.';

grant select (roommate_profile_visible) on public.users to authenticated;
revoke update (roommate_profile_visible) on public.users from authenticated, anon;

create index if not exists users_host_roommate_visible_idx
  on public.users (last_active_at desc)
  where role = 'host' and roommate_profile_visible;

create or replace function private.is_roommate_candidate(p_role text, p_visible boolean)
returns boolean
language sql
immutable
set search_path to ''
as $$ select p_role = 'renter' or (p_role = 'host' and coalesce(p_visible, false)) $$;

-- Own row only. Turning ON needs a host account that is not paused / deleted. Turning OFF always works (any role; a no-op for renters).
create or replace function public.set_my_roommate_profile_visible(p_visible boolean)
returns boolean
language plpgsql
volatile
security definer
set search_path to ''
as $$
declare
  me uuid := (select auth.uid());
  r public.users%rowtype;
begin
  if me is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  select * into r from public.users where id = me;
  if not found then
    raise exception 'no_user_row' using errcode = 'P0002';
  end if;
  if coalesce(p_visible, false) then
    if r.role <> 'host' then
      raise exception 'only_hosts_can_enable_roommate_profile' using errcode = '42501';
    end if;
    if coalesce(r.is_deleted, false) or coalesce(r.account_restricted, false) then
      raise exception 'account_paused' using errcode = '42501';
    end if;
  end if;
  update public.users set roommate_profile_visible = coalesce(p_visible, false) where id = me;
  return coalesce(p_visible, false);
end;
$$;

revoke all on function public.set_my_roommate_profile_visible(boolean) from public, anon;
grant execute on function public.set_my_roommate_profile_visible(boolean) to authenticated;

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
       and private.is_roommate_candidate(u.role, u.roommate_profile_visible)   -- draft 191: renters + opted-in hosts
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
     and private.is_roommate_candidate(me.role, me.roommate_profile_visible)   -- draft 191
     and private.is_roommate_candidate(u.role, u.roommate_profile_visible)     -- draft 191
     and not private.is_restricted(p.user_id)
     and (p.pet_allergy is not null or p.has_service_animal is not null)
$function$;

-- Grants on the two replaced functions are kept by CREATE OR REPLACE; restated for clarity.
grant execute on function public.filter_roommate_candidates(uuid[], uuid, text) to authenticated, service_role;
grant execute on function public.roommate_pet_flags(uuid[]) to authenticated, service_role;

commit;
