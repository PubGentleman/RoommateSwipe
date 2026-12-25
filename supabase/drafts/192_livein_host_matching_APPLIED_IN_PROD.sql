-- STATUS CORRECTION (Dec 25 2026, CTO-120): this change IS LIVE in production (lnjupgvvsbdooomvdjho).
-- The older "NOT APPLIED" / "PROPOSED" wording below is historical. Do NOT re-run it against production.
-- See supabase/migrations/README.md.
-- Draft 192: live-in host matching. PROPOSED, NOT APPLIED.
-- Approved by Errol (Dec 14-15 2026: "yes" to "What are you looking for?", the "About you" step and the host match score; AI-learning
-- add-on Dec 15 12:14 AM). LOCAL BUILD ONLY (branch livein-host-matching-1215). Do NOT apply without the owner's go.
-- Depends on draft 191 (users.roommate_profile_visible). Apply 191 first.
--
-- What it does
--   1. users.host_renter_search text NULL ('whole_apartment' | 'with_roommates'): a host's answer to "What are you looking for?"
--      the first time they open renter mode. NULL = not asked yet. Readable by the owner through get_my_user (whole own row);
--      NOT writable by clients: the only writer is public.set_my_host_renter_search (own row, host accounts only).
--      Choosing 'whole_apartment' also turns users.roommate_profile_visible off (that switch is not offered for a whole-apartment search).
--   2. profiles.host_about_you_at timestamptz NULL: when a live-in host last saved the "About you" step. The answers themselves go
--      into the SAME profile columns renters use (sleep_schedule, cleanliness, ...). Only written by public.mark_my_host_about_you.
--      The livein-host-score Edge Function shows "You & the host" only when this is set and enough answers exist.
--   No other table changes: learning reuses match_learning_signals / match_preference_models (rows written by the Edge Function with
--   the service role, same shape as the app's own swipe signals).
-- Rollback: 192_livein_host_matching.rollback.sql
-- Ship order: apply 191, apply this, deploy Edge Function livein-host-score, then flip LIVE_IN_HOST_MATCHING_ENABLED and
-- HOST_ROOMMATE_PROFILE_ENABLED (supabase/functions/_shared/featureFlags.ts) in the same app release.

begin;

alter table public.users add column if not exists host_renter_search text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'users_host_renter_search_check') then
    alter table public.users add constraint users_host_renter_search_check
      check (host_renter_search is null or host_renter_search in ('whole_apartment', 'with_roommates'));
  end if;
end $$;
comment on column public.users.host_renter_search is
  'Host in renter mode: what they are looking for (draft 192). NULL = not asked yet. Written only by set_my_host_renter_search.';
revoke update (host_renter_search) on public.users from authenticated, anon;

alter table public.profiles add column if not exists host_about_you_at timestamptz;
comment on column public.profiles.host_about_you_at is
  'Live-in host saved the "About you" step (draft 192). Written only by mark_my_host_about_you.';
revoke update (host_about_you_at) on public.profiles from authenticated, anon;

-- Own row only, host accounts that are not paused / deleted. Returns the stored answer.
create or replace function public.set_my_host_renter_search(p_choice text)
returns text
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
  if p_choice is null or p_choice not in ('whole_apartment', 'with_roommates') then
    raise exception 'invalid_choice' using errcode = '22023';
  end if;
  select * into r from public.users where id = me;
  if not found then
    raise exception 'no_user_row' using errcode = 'P0002';
  end if;
  if r.role <> 'host' then
    raise exception 'hosts_only' using errcode = '42501';
  end if;
  if coalesce(r.is_deleted, false) or coalesce(r.account_restricted, false) then
    raise exception 'account_paused' using errcode = '42501';
  end if;
  update public.users
     set host_renter_search = p_choice,
         roommate_profile_visible = case when p_choice = 'whole_apartment' then false else roommate_profile_visible end
   where id = me;
  return p_choice;
end;
$$;
revoke all on function public.set_my_host_renter_search(text) from public, anon;
grant execute on function public.set_my_host_renter_search(text) to authenticated;

-- Own row only, host accounts. p_answered = false clears the marker (no host score until saved again).
create or replace function public.mark_my_host_about_you(p_answered boolean default true)
returns timestamptz
language plpgsql
volatile
security definer
set search_path to ''
as $$
declare
  me uuid := (select auth.uid());
  r public.users%rowtype;
  v timestamptz := case when coalesce(p_answered, true) then now() else null end;
begin
  if me is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  select * into r from public.users where id = me;
  if not found then
    raise exception 'no_user_row' using errcode = 'P0002';
  end if;
  if r.role <> 'host' then
    raise exception 'hosts_only' using errcode = '42501';
  end if;
  update public.profiles set host_about_you_at = v where user_id = me;
  return v;
end;
$$;
revoke all on function public.mark_my_host_about_you(boolean) from public, anon;
grant execute on function public.mark_my_host_about_you(boolean) to authenticated;

commit;
