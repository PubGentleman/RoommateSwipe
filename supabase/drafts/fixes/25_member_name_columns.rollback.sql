drop trigger if exists agent_invites_display_name on public.agent_group_invites;
drop trigger if exists preformed_members_display_name on public.preformed_group_members;
drop function if exists public.member_name_as_display_name();
-- names already rewritten stay in their short form (nothing to restore: the old values were client-supplied copies of full names).
