-- DRAFT 04 - NOT APPLIED. Fixes: missing RPCs called by the client.
--   * consume_daily_action(p_kind)  - agent/company outreach + claims daily cap (client fails closed => outreach always denied today)
--   * increment_vote_count(item_id, delta) - group apartment voting (3 call sites; RPC absent live)
--   * record_listing_view(p_listing_id) - listing view counter (client calls record_listing_view; only track_listing_view(uuid, uuid) exists live)
--   * profiles.commute_address (private column) - questionnaire saves it; column absent live so saving fails for anyone who fills it in
-- Verified live (read-only, Dec 2 2026): daily_action_counters(user_id, day, kind, count) exists, PK (user_id, day, kind), kind CHECK in
-- ('claims','outreach'); group_shortlist(id, preformed_group_id, listing_id, added_by, notes, vote_count, created_at);
-- group_shortlist_votes(id, shortlist_item_id, user_id, vote smallint, voted_at); listing_views exists; license_is_active() does NOT exist live.
-- Additive + idempotent (except the tightening of vote policies in section 3, which only drops duplicate over-permissive policies).
-- Rollback: 04_missing_rpcs_votes_daily_actions.rollback.sql

-- 1) consume_daily_action: limits claims=10, outreach=40 (repo migration 20261130000500/0700). The licence check from 0700 is applied only
--    when license_is_active() exists, so this works today and tightens automatically once the licence migration is applied.
create or replace function public.consume_daily_action(p_kind text)
returns boolean
language plpgsql security definer
set search_path = public
as $$
declare
  lim int := case p_kind when 'claims' then 10 when 'outreach' then 40 else 0 end;
  c int;
  ok boolean := true;
begin
  if auth.uid() is null or lim = 0 then return false; end if;
  if to_regprocedure('public.license_is_active(uuid)') is not null then
    execute 'select public.license_is_active($1)' into ok using auth.uid();
    if not coalesce(ok, false) then return false; end if;
  end if;
  insert into public.daily_action_counters (user_id, kind, count) values (auth.uid(), p_kind, 1)
  on conflict (user_id, day, kind) do update set count = public.daily_action_counters.count + 1
    where public.daily_action_counters.count < lim
  returning count into c;
  return c is not null;
end $$;
revoke all on function public.consume_daily_action(text) from public, anon;
grant execute on function public.consume_daily_action(text) to authenticated;

-- 2) Group voting: keep group_shortlist.vote_count in sync with the vote rows by trigger (no client arithmetic).
create or replace function public.sync_shortlist_vote_count()
returns trigger
language plpgsql security definer
set search_path = public
as $$
declare item uuid := coalesce(new.shortlist_item_id, old.shortlist_item_id);
begin
  update public.group_shortlist s
     set vote_count = coalesce((select sum(v.vote)::int from public.group_shortlist_votes v where v.shortlist_item_id = item), 0)
   where s.id = item;
  return null;
end $$;
revoke all on function public.sync_shortlist_vote_count() from public, anon, authenticated;
drop trigger if exists trg_sync_shortlist_vote_count on public.group_shortlist_votes;
create trigger trg_sync_shortlist_vote_count
  after insert or update or delete on public.group_shortlist_votes
  for each row execute function public.sync_shortlist_vote_count();

-- Compatibility for older builds that still call the RPC: ignores delta, recomputes from the rows, members only.
create or replace function public.increment_vote_count(item_id uuid, delta integer default 0)
returns void
language plpgsql security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not public.is_shortlist_item_member(item_id) then
    raise exception 'not a member of this group' using errcode = '42501';
  end if;
  update public.group_shortlist s
     set vote_count = coalesce((select sum(v.vote)::int from public.group_shortlist_votes v where v.shortlist_item_id = item_id), 0)
   where s.id = item_id;
end $$;
revoke all on function public.increment_vote_count(uuid, integer) from public, anon;
grant execute on function public.increment_vote_count(uuid, integer) to authenticated;

-- 3) Vote policies: live has BOTH member-scoped policies and older permissive duplicates that let any user vote on
--    any shortlist item and read every vote (permissive policies are OR-ed). Drop the permissive duplicates only.
drop policy if exists "Users can delete own votes" on public.group_shortlist_votes;
drop policy if exists "Users can insert own votes" on public.group_shortlist_votes;
drop policy if exists "Group members can view votes" on public.group_shortlist_votes;
drop policy if exists "Users can update own votes" on public.group_shortlist_votes;
-- remaining (kept): group_shortlist_votes_select / _insert / _update / _delete, all gated by is_shortlist_item_member().

-- 4) Listing views: client calls record_listing_view(p_listing_id, p_viewer_id); live only has track_listing_view(uuid, uuid)
--    (SECURITY INVOKER, assigns ROW_COUNT to a boolean). Verified live: listing_views(id, listing_id, viewer_id, view_date,
--    last_viewed_at, view_count) with a unique (listing_id, viewer_id) (track_listing_view relies on it).
create or replace function public.record_listing_view(p_listing_id uuid, p_viewer_id uuid default null)
returns void
language plpgsql security definer
set search_path = public
as $$
begin
  if auth.uid() is null then return; end if;
  if p_viewer_id is not null and p_viewer_id <> auth.uid() then return; end if; -- you can only record your own view
  if exists (select 1 from public.listings l where l.id = p_listing_id and l.host_id = auth.uid()) then return; end if; -- own listing
  insert into public.listing_views (listing_id, viewer_id, view_date, last_viewed_at, view_count)
  values (p_listing_id, auth.uid(), current_date, now(), 1)
  on conflict (listing_id, viewer_id)
  do update set last_viewed_at = now(), view_count = public.listing_views.view_count + 1;
end $$;
revoke all on function public.record_listing_view(uuid, uuid) from public, anon;
grant execute on function public.record_listing_view(uuid, uuid) to authenticated;

-- 5) Private commute address (self only). New profiles columns are NOT granted to clients (fail closed), so other people can never
--    read it; the owner reads it through get_my_profile(). Do NOT add it to PROFILE_PUBLIC_COLUMNS.
alter table public.profiles add column if not exists commute_address text;
