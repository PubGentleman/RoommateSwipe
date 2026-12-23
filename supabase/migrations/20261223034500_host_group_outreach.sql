-- host_group_outreach (Dec 22 2026, pre-production polish): proactive host -> renter-group outreach log.
-- services/hostOutreachService.ts reads/writes this table (columns id, host_id, group_id, listing_id, message, sent_at)
-- and falls back to the on-device log when it is missing. Additive only: creates one new table, its indexes,
-- RLS policies and one new RPC (increment_daily_outreach) that the same service calls after a successful insert.
-- Safe to re-run (IF NOT EXISTS / DROP POLICY IF EXISTS / CREATE OR REPLACE).

create table if not exists public.host_group_outreach (
  id          uuid primary key default gen_random_uuid(),
  host_id     uuid not null default auth.uid() references public.users(id) on delete cascade,
  group_id    uuid not null references public.groups(id) on delete cascade,
  listing_id  uuid references public.listings(id) on delete set null,
  message     text not null,
  sent_at     timestamptz not null default now(),
  constraint host_group_outreach_message_len check (char_length(btrim(message)) between 1 and 4000)
);

create index if not exists host_group_outreach_host_sent_idx
  on public.host_group_outreach (host_id, sent_at desc);
create index if not exists host_group_outreach_host_group_sent_idx
  on public.host_group_outreach (host_id, group_id, sent_at desc);
create index if not exists host_group_outreach_group_sent_idx
  on public.host_group_outreach (group_id, sent_at desc);

alter table public.host_group_outreach enable row level security;

revoke all on public.host_group_outreach from anon;
revoke all on public.host_group_outreach from authenticated;
grant select, insert on public.host_group_outreach to authenticated;
grant all on public.host_group_outreach to service_role;

-- Hosts read only their own outreach.
drop policy if exists host_group_outreach_select_own on public.host_group_outreach;
create policy host_group_outreach_select_own on public.host_group_outreach
  for select to authenticated
  using (host_id = (select auth.uid()));

-- Members (incl. admins) of the addressed group can read outreach sent to their group.
drop policy if exists host_group_outreach_select_group_member on public.host_group_outreach;
create policy host_group_outreach_select_group_member on public.host_group_outreach
  for select to authenticated
  using (public.is_group_member(group_id));

-- Hosts insert only as themselves, and only for their own listing when a listing is attached.
drop policy if exists host_group_outreach_insert_own on public.host_group_outreach;
create policy host_group_outreach_insert_own on public.host_group_outreach
  for insert to authenticated
  with check (
    host_id = (select auth.uid())
    and (
      listing_id is null
      or exists (select 1 from public.listings l where l.id = listing_id and l.host_id = (select auth.uid()))
    )
  );

-- Daily outreach counter called by sendProactiveOutreach after the insert. Stored in the existing
-- daily_action_counters table (kind 'outreach'); only the caller can bump their own counter.
create or replace function public.increment_daily_outreach(p_host_id uuid, p_date_key text)
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_day date;
begin
  if v_uid is null or p_host_id is distinct from v_uid then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  begin
    v_day := p_date_key::date;
  exception when others then
    v_day := (now() at time zone 'utc')::date;
  end;
  insert into public.daily_action_counters (user_id, day, kind, count)
  values (v_uid, v_day, 'outreach', 1)
  on conflict (user_id, day, kind) do update set count = public.daily_action_counters.count + 1;
end $$;

revoke all on function public.increment_daily_outreach(uuid, text) from public;
revoke all on function public.increment_daily_outreach(uuid, text) from anon;
grant execute on function public.increment_daily_outreach(uuid, text) to authenticated;
grant execute on function public.increment_daily_outreach(uuid, text) to service_role;
