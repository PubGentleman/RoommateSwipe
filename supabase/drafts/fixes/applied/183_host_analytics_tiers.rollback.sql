-- Rollback for draft 183. Restores record_listing_view exactly as live on Dec 14 2026 and drops everything 183 added.
begin;
drop trigger if exists lae_saved on public.saved_listings;
drop trigger if exists lae_interest on public.interest_cards;
drop trigger if exists lae_apartment on public.apartment_inquiries;
drop trigger if exists lae_group_inquiry on public.groups;

create or replace function public.record_listing_view(p_listing_id uuid, p_viewer_id uuid default null::uuid)
returns void language plpgsql security definer set search_path to 'public' as $function$
begin
  if auth.uid() is null then return; end if;
  if p_viewer_id is not null and p_viewer_id <> auth.uid() then return; end if; -- you can only record your own view
  if exists (select 1 from public.listings l where l.id = p_listing_id and l.host_id = auth.uid()) then return; end if; -- own listing
  insert into public.listing_views (listing_id, viewer_id, view_date, last_viewed_at, view_count)
  values (p_listing_id, auth.uid(), current_date, now(), 1)
  on conflict (listing_id, viewer_id)
  do update set last_viewed_at = now(), view_count = public.listing_views.view_count + 1;
end $function$;

drop function if exists public.host_analytics_for(uuid, integer);
drop function if exists public.get_host_analytics(integer);
drop function if exists private.host_analytics_payload(uuid, integer);
drop function if exists private.host_analytics_tier(uuid);
drop function if exists private.trg_lae_saved();
drop function if exists private.trg_lae_interest();
drop function if exists private.trg_lae_apartment();
drop function if exists private.trg_lae_group_inquiry();
drop function if exists private.log_listing_event(uuid, text, uuid, text, uuid, timestamptz);
drop table if exists public.analytics_meta;
drop table if exists public.listing_analytics_events;
commit;
