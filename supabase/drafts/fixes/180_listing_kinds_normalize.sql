-- Draft 180 (Dec 14 2026, Wave 1, host listings audit items 1 and 4). NOT APPLIED. Review with draft 138 (also not applied here).
-- One set of listing kind values for the app and the web:
--   room_type      'private' -> 'room', 'shared' -> 'shared_room'  (the web form wrote private/shared, the phone room/shared_room)
--   property_type  'apartment' | 'condo' | 'house' | 'townhouse' -> 'lease' (the web form stored the building; the phone stores lease/sublet,
--                  and the phone Sublet filter checks property_type = 'sublet'). No web listing could be a sublet before Wave 1.
-- The Wave 1 app/web code already reads every old spelling (utils/listingKinds.ts), so this draft is cleanup, not a deploy blocker.
-- A backup of the changed values is kept so the rollback restores them exactly.
-- Apply order: 138 (listing_type trigger) first, then 180. Both are safe before or after the Wave 1 deploy.
begin;
create table if not exists private.listing_kinds_backup_180 (
  listing_id uuid primary key,
  room_type text,
  property_type text,
  backed_up_at timestamptz not null default now()
);
revoke all on private.listing_kinds_backup_180 from public, anon, authenticated;

insert into private.listing_kinds_backup_180 (listing_id, room_type, property_type)
select id, room_type, property_type
  from public.listings
 where lower(coalesce(room_type, '')) in ('private', 'shared')
    or lower(coalesce(property_type, '')) in ('apartment', 'condo', 'house', 'townhouse')
on conflict (listing_id) do nothing;

update public.listings set room_type = 'room' where lower(room_type) = 'private';
update public.listings set room_type = 'shared_room' where lower(room_type) = 'shared';
update public.listings set property_type = 'lease' where lower(coalesce(property_type, '')) in ('apartment', 'condo', 'house', 'townhouse');
commit;
