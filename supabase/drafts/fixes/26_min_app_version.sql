-- 26_min_app_version.sql
-- STATUS: DRAFT v1. NOT APPLIED. Written Dec 2 2026 (ET).
-- WHY: Elon decision (4): the revoke of users.last_name / users.full_name (draft 24, "migration C") is gated on a minimum native app version. An old build that still selects
--   those columns would fail every users query after C. This gives the server a number the app checks at start and on every return to the foreground; a build below it
--   shows only an "Please update" screen instead of a half-working app.
-- LIMIT (be honest): builds that do not contain the check (everything before the build that ships hooks/useUpdateRequired) cannot be blocked by it. They stay broken after C until
--   their user updates. So C waits until (a) TestFlight/store builds with the check are out and (b) API logs (X-Client-Info tag) show the old builds are gone. See plan-last-name-privacy.md.
-- WHAT: table app_min_versions (platform ios|android -> min_version), RLS on with no policies (nobody reads or writes it directly), and get_min_app_version(p_platform) callable by
--   anon and authenticated (the check runs before sign-in). SEEDED EMPTY, so applying this changes nothing for any user: the gate is off until a row is inserted by hand
--   (as the postgres/service role): insert into public.app_min_versions (platform, min_version) values ('ios','1.0.3') on conflict (platform) do update set min_version = excluded.min_version, updated_at = now();
-- RISKS: none while the table is empty. Rollback: 26_min_app_version.rollback.sql.

create table if not exists public.app_min_versions (
  platform    text primary key check (platform in ('ios', 'android')),
  min_version text not null check (min_version ~ '^[0-9]+(\.[0-9]+){0,3}$'),
  updated_at  timestamptz not null default now()
);
alter table public.app_min_versions enable row level security;
revoke all on public.app_min_versions from public, anon, authenticated;

create or replace function public.get_min_app_version(p_platform text)
returns text
language sql
stable
security definer
set search_path to ''
as $function$
  select m.min_version from public.app_min_versions m where m.platform = p_platform;
$function$;
revoke all on function public.get_min_app_version(text) from public;
grant execute on function public.get_min_app_version(text) to anon, authenticated;
