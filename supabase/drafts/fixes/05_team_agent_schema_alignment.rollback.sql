-- ROLLBACK for 05 (columns are kept: dropping them would delete data; commands shown commented).
drop trigger if exists trg_notify_agent_group_invite on public.agent_group_invites;
drop function if exists public.notify_agent_group_invite();
-- alter table public.team_members drop column if exists full_name;
-- alter table public.agent_group_invites drop column if exists agent_name, drop column if exists listing_title, drop column if exists listing_rent,
--   drop column if exists listing_bedrooms, drop column if exists listing_neighborhood, drop column if exists listing_available_date, drop column if exists group_members;
