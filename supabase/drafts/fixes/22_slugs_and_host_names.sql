-- 22_slugs_and_host_names.sql
-- STATUS: DRAFT v1. NOT APPLIED. Written Dec 2 2026 (ET). Needs 21 first. Elon decision (2): profile_slug = display_name + random suffix; OLD LINKS BREAK (accepted).
--   Also keeps `listings.host_name` (a text copy of the host's name that renders next to a listing) in "First L." / business-name form.
-- LIVE FACTS (read-only, Dec 2 2026): 393 users; 324 have a profile_slug; 316 of those contain a hyphen, i.e. carry first AND last name parts; public_profile_enabled is TRUE for
--   0 users, so 0 PUBLIC profile pages exist today, and no slug has been published through the public-profile feature. The only places that build a link from a slug
--   are the testimonial request/share link (screens/shared/TestimonialsScreen, ProfileScreen) for users who already sent one. 1 listing, host_name NULL on it.
-- WHAT:
--   1. private.profile_slug_backup(user_id, old_slug, saved_at): rollback source for the old slugs (private schema, no client access).
--   2. public.make_profile_slug(display, id): slug = lower alnum words of the display name + '-' + 8 random hex chars; 'member' when nothing usable; loops on the unique index.
--   3. generate_profile_slug() trigger function v2: when profile_slug is NULL and a name exists, builds it from the DISPLAY name (never the full name).
--   4. Backfill: back up, then regenerate profile_slug for every user that has one (324 rows today). Fires set_users_updated_at once per row.
--   5. listings.host_name: trigger listings_set_host_name copies users.display_name of host_id on insert / update of host_name or host_id (so a client can never write a
--      last name there); backfill existing non-null host_name from the host's display_name (0 rows today).
--   6. revoke INSERT/UPDATE (profile_slug) from authenticated: today (read-only check) a signed-in user may write their OWN profile_slug directly, so they could pick a
--      slug with their last name. No client code writes it (grep: reads only). The trigger and backfill run as the table owner / definer and are unaffected.
-- RISKS: (1) old profile / testimonial links stop working (accepted). (2) non-Latin names give 'member-<hex>' slugs. (3) the trigger on listings runs on every listing write
--   (one primary-key lookup). (4) new table in schema private (+1 table in baseline count; excluded from PostgREST).
-- Rollback: 22_slugs_and_host_names.rollback.sql (restores old slugs from the backup table, old trigger function, drops the listings trigger; the backup table is kept
--   until you drop it by hand).

create schema if not exists private;

create table if not exists private.profile_slug_backup (
  user_id uuid primary key,
  old_slug text,
  saved_at timestamptz not null default now()
);
revoke all on private.profile_slug_backup from public, anon, authenticated;

create or replace function public.make_profile_slug(p_display text, p_id uuid)
returns text
language plpgsql
security definer
set search_path to ''
as $function$
declare
  base text;
  cand text;
begin
  base := lower(regexp_replace(coalesce(p_display, ''), '[^a-zA-Z0-9]+', '-', 'g'));
  base := trim(both '-' from base);
  if base = '' then base := 'member'; end if;
  base := left(base, 40);
  loop
    cand := base || '-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8);
    exit when not exists (select 1 from public.users u where u.profile_slug = cand and u.id is distinct from p_id);
  end loop;
  return cand;
end;
$function$;
revoke all on function public.make_profile_slug(text, uuid) from public, anon, authenticated;

create or replace function public.generate_profile_slug()
returns trigger
language plpgsql
set search_path to ''
as $function$
declare d text;
begin
  if new.profile_slug is null then
    d := public.compute_display_name(new.first_name, new.last_name, new.full_name, new.host_type, new.company_name);
    if d is not null then
      new.profile_slug := public.make_profile_slug(d, new.id);
    end if;
  end if;
  return new;
end;
$function$;

-- Backfill (back up first).
insert into private.profile_slug_backup (user_id, old_slug)
select id, profile_slug from public.users where profile_slug is not null
on conflict (user_id) do nothing;

update public.users u
   set profile_slug = public.make_profile_slug(
         coalesce(u.display_name, public.compute_display_name(u.first_name, u.last_name, u.full_name, u.host_type, u.company_name)), u.id)
 where u.profile_slug is not null;

-- listings.host_name
create or replace function public.listings_set_host_name()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
begin
  if new.host_id is not null and new.host_name is not null then
    new.host_name := (select u.display_name from public.users u where u.id = new.host_id);
  end if;
  return new;
end;
$function$;
revoke all on function public.listings_set_host_name() from public, anon, authenticated;

drop trigger if exists listings_set_host_name on public.listings;
create trigger listings_set_host_name
  before insert or update of host_name, host_id on public.listings
  for each row execute function public.listings_set_host_name();

update public.listings l
   set host_name = u.display_name
  from public.users u
 where u.id = l.host_id and l.host_name is not null and l.host_name is distinct from u.display_name;

revoke insert (profile_slug), update (profile_slug) on public.users from authenticated;
