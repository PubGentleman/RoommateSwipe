-- 25_member_name_columns.sql
-- STATUS: DRAFT v1. NOT APPLIED. Written Dec 2 2026 (ET). Needs 21 first (company names). Elon decision (5): no last names from the API for anyone, including inside groups.
-- WHY: two tables store a person's name as TEXT that other people can read, and the writer is the client (or any caller): preformed_group_members.name (set by
--   join_group_by_code from the name the client sends, readable by the other members) and agent_group_invites.agent_name (readable by the invited renter). Hiding
--   users.last_name does not help if the app copies a full name into these rows.
-- WHAT: one BEFORE INSERT/UPDATE trigger function, two triggers.
--   preformed_group_members: when user_id is set, name := that user's display_name (business name for company accounts); when user_id is NULL (a person the group lead typed in
--   who has no account) name := compute_display_name(NULL, NULL, name), i.e. "First L." (idempotent on an already shortened name).
--   agent_group_invites: when agent_id is set, agent_name := that user's display_name.
--   Backfill: existing rows (0 today in both tables).
-- NOT COVERED (documented exceptions in plan-last-name-privacy.md): team_members.full_name (typed by the company owner for an invitee, visible to that company's team; 0 rows),
--   group_members.nickname (chosen by the member), license_review_queue.legal_name and affiliate_payout_voids.voided_by_name (staff-only tables).
-- RISKS: LOW. A BEFORE trigger that rewrites a text column; one primary-key lookup per write; tables are empty today.
-- Rollback: 25_member_name_columns.rollback.sql.

create or replace function public.member_name_as_display_name()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
begin
  if tg_table_name = 'preformed_group_members' then
    if new.user_id is not null then
      new.name := coalesce((select u.display_name from public.users u where u.id = new.user_id), public.compute_display_name(null, null, new.name), 'Member');
    else
      new.name := coalesce(public.compute_display_name(null, null, new.name), 'Member');
    end if;
  elsif tg_table_name = 'agent_group_invites' then
    if new.agent_id is not null then
      new.agent_name := (select u.display_name from public.users u where u.id = new.agent_id);
    end if;
  end if;
  return new;
end;
$function$;
revoke all on function public.member_name_as_display_name() from public, anon, authenticated;

drop trigger if exists preformed_members_display_name on public.preformed_group_members;
create trigger preformed_members_display_name
  before insert or update of name, user_id on public.preformed_group_members
  for each row execute function public.member_name_as_display_name();

drop trigger if exists agent_invites_display_name on public.agent_group_invites;
create trigger agent_invites_display_name
  before insert or update of agent_name, agent_id on public.agent_group_invites
  for each row execute function public.member_name_as_display_name();

-- Backfill (0 rows today).
update public.preformed_group_members m
   set name = coalesce((select u.display_name from public.users u where u.id = m.user_id), public.compute_display_name(null, null, m.name), 'Member')
 where m.name is distinct from coalesce((select u.display_name from public.users u where u.id = m.user_id), public.compute_display_name(null, null, m.name), 'Member');
update public.agent_group_invites i
   set agent_name = u.display_name
  from public.users u
 where u.id = i.agent_id and i.agent_name is distinct from u.display_name;
