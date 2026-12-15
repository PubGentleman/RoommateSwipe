-- Rollback for 01_renter_paywall_DRAFT.sql (DRAFT, not applied). Removes every trigger/function it added and the switch row.
begin;
drop trigger if exists renter_paywall_guard on public.interest_cards;
drop trigger if exists renter_paywall_guard on public.super_interests;
drop trigger if exists renter_paywall_guard on public.messages;
drop trigger if exists renter_paywall_guard on public.groups;
drop trigger if exists renter_paywall_guard on public.group_members;
drop trigger if exists renter_paywall_guard on public.group_messages;
drop trigger if exists renter_paywall_guard on public.group_likes;
drop trigger if exists renter_paywall_guard on public.group_invites;
drop trigger if exists renter_paywall_guard on public.group_join_requests;
drop function if exists private.renter_paywall_interest_cards(), private.renter_paywall_super_interests(), private.renter_paywall_messages(),
  private.renter_paywall_groups(), private.renter_paywall_group_members(), private.renter_paywall_group_messages(),
  private.renter_paywall_group_likes(), private.renter_paywall_group_invites(), private.renter_paywall_group_join_requests();
drop function if exists public.my_renter_access();
drop function if exists private.assert_renter_plan(uuid, text), private.renter_tier(uuid), private.is_roommate_group(uuid), private.is_renter(uuid), private.renter_swipes_today(uuid), private.renter_paywall_on();
delete from public.app_config where key = 'renter_paywall_enabled';
commit;
