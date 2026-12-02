-- DRAFT 05 - NOT APPLIED. Fixes: client/schema mismatches for host / agent / company features.
-- Verified live (read-only, Dec 2 2026):
--   team_members(id, company_id, member_id, email, role, status, invited_at, joined_at, created_at, updated_at,
--                agent_license_number, agent_specialties)  - NO full_name column; no table company_team_members.
--   agent_group_invites(id, agent_id, renter_id, group_id, listing_id, status, message, sent_at, responded_at)
--                - the client insert also writes agent_name, listing_title, listing_rent, listing_bedrooms,
--                  listing_neighborhood, listing_available_date, group_members -> every agent outreach insert errored.
--   notifications INSERT policy = service role only (by design), so client-side notification inserts always failed.
-- The client code was changed to the live names (team_members.company_id / member_id; agent_group_invites.agent_id).
-- Additive + idempotent. Rollback: 05_team_agent_schema_alignment.rollback.sql

-- 1) team invites store the invitee name
alter table public.team_members add column if not exists full_name text;

-- 2) snapshot columns the agent outreach row carries for display (so the renter's invite card does not need extra joins)
alter table public.agent_group_invites add column if not exists agent_name text;
alter table public.agent_group_invites add column if not exists listing_title text;
alter table public.agent_group_invites add column if not exists listing_rent integer;
alter table public.agent_group_invites add column if not exists listing_bedrooms integer;
alter table public.agent_group_invites add column if not exists listing_neighborhood text;
alter table public.agent_group_invites add column if not exists listing_available_date text;
alter table public.agent_group_invites add column if not exists group_members jsonb not null default '[]'::jsonb;

-- 3) renter notification for an agent invite, written by the database (the client cannot insert notifications)
create or replace function public.notify_agent_group_invite()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  insert into public.notifications (user_id, type, title, body, data, read)
  values (
    new.renter_id,
    'agent_invite',
    coalesce(nullif(new.agent_name, ''), 'An agent') || ' wants you in their group!',
    case when new.listing_title is not null and new.listing_title <> 'No listing assigned yet'
         then '"' || new.listing_title || '"' || coalesce(' - ' || new.listing_bedrooms::text || 'BR', '') ||
              coalesce(' at $' || new.listing_rent::text || '/mo', '')
         else 'You have a new group invitation from an agent' end,
    jsonb_build_object('agentInviteId', new.id, 'groupId', new.group_id, 'listingId', new.listing_id),
    false
  );
  return new;
end $$;
revoke all on function public.notify_agent_group_invite() from public, anon, authenticated;
drop trigger if exists trg_notify_agent_group_invite on public.agent_group_invites;
create trigger trg_notify_agent_group_invite after insert on public.agent_group_invites
  for each row execute function public.notify_agent_group_invite();
