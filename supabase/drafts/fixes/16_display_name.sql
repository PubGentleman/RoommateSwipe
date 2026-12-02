-- 16_display_name.sql
-- STATUS: DRAFT. NOT APPLIED. NEEDS REVIEW AND APPROVAL BEFORE APPLY (Elon approved the work Dec 2 2026 10:53 AM ET, local only).
--
-- Goal: other people should see "First L." (first name + last initial), never a last name or full name.
-- This draft is PHASE 1 and is purely additive:
--   * users.display_name (nullable text), kept in sync by a trigger from first_name / last_name / full_name
--   * a backfill for the existing rows
--   * SELECT on the new column for `authenticated` (the other public columns are granted the same way; see lib/publicColumns.ts)
-- It does NOT revoke anything. full_name / last_name stay readable, so nothing breaks if it is applied.
--
-- ORDER (important):
--   1. Apply THIS file first. The new client (branch role-separation) selects `display_name`, and PostgREST answers "column does not
--      exist / permission denied" for a column that is not there or not granted, which would break every users query in that build.
--   2. Deploy the web build (and the app build) that reads display_name for other people's names.
--   3. LATER, as a SEPARATE migration (not in this file, not drafted yet): revoke SELECT on users.last_name and users.full_name
--      from `authenticated`, and drop them from USER_PUBLIC_COLUMNS in lib/publicColumns.ts. Do not run the revoke until the web deploy
--      from step 2 is live AND the remaining-readers list in role-separation-map.md (section 9) is empty, or old builds and the
--      unconverted screens will get "permission denied" on their users selects.
--   (profile_slug is generated from full_name by trg_generate_slug and is a public column; it exposes the last name too. Decide that
--   separately before the revoke.)
-- Side effect: the backfill UPDATE fires set_users_updated_at, so updated_at changes for every row once.
-- Rollback: 16_display_name.rollback.sql (roll the CLIENT back first; a client that selects display_name breaks without the column).

alter table public.users add column if not exists display_name text;

-- Same rule as utils/displayName.ts computeDisplayName(). Names are whitespace-normalised; last_name falls back to the last word of
-- full_name; first_name falls back to the first word of full_name; the last name is reduced to one capital initial plus a period.
create or replace function public.compute_display_name(p_first text, p_last text, p_full text)
returns text
language sql
immutable
set search_path to ''
as $function$
  with n as (
    select nullif(btrim(regexp_replace(coalesce(p_full, ''), '\s+', ' ', 'g')), '') as full_clean,
           nullif(btrim(regexp_replace(coalesce(p_first, ''), '\s+', ' ', 'g')), '') as first_clean,
           nullif(btrim(regexp_replace(coalesce(p_last, ''), '\s+', ' ', 'g')), '') as last_clean
  ), p as (
    select coalesce(first_clean, split_part(full_clean, ' ', 1)) as f,
           coalesce(last_clean, case when position(' ' in full_clean) > 0 then regexp_replace(full_clean, '^.*\s', '') end) as l
    from n
  )
  select case
           when nullif(f, '') is null then null
           when nullif(l, '') is null then f
           else f || ' ' || upper(left(l, 1)) || '.'
         end
  from p;
$function$;

create or replace function public.users_sync_display_name()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
begin
  new.display_name := public.compute_display_name(new.first_name, new.last_name, new.full_name);
  return new;
end;
$function$;

drop trigger if exists users_sync_display_name on public.users;
create trigger users_sync_display_name
  before insert or update of first_name, last_name, full_name on public.users
  for each row execute function public.users_sync_display_name();

-- Backfill (one statement). Rows with no name at all stay NULL; the app falls back to "Member".
update public.users
   set display_name = public.compute_display_name(first_name, last_name, full_name)
 where display_name is distinct from public.compute_display_name(first_name, last_name, full_name);

-- Readable like the other public columns; NOT writable by clients (only the trigger sets it).
grant select (display_name) on public.users to authenticated;
-- Both functions are used only by the trigger (which runs as the owner); clients never call them.
revoke all on function public.compute_display_name(text, text, text) from public, anon, authenticated;
revoke all on function public.users_sync_display_name() from public, anon, authenticated;

-- Post-apply checks (read only):
--   select count(*) filter (where display_name is null) as no_name, count(*) as total from public.users;
--   select first_name, last_name, display_name from public.users limit 5;    -- spot check, do not paste results into chat
