-- Draft 138 (Dec 7 2026, apartment fit / renter types): keep listings.listing_type in step with listings.room_type.
-- Why: the web listing forms write only room_type ('entire' | 'private' | 'shared'), so listing_type kept its default 'room'
-- and every web-created whole unit was stored as a "room" listing. The phone form writes listing_type 'shared_room' for shared
-- rooms, which the listings_listing_type_check constraint ('room' | 'entire_apartment') rejects, so that save failed.
-- This BEFORE trigger derives listing_type from room_type (room_type is what both forms show the host). It does not read or
-- change any gender field (the existing fair-housing gate trigger still runs after it and is untouched). No AI.
create or replace function public.listings_sync_listing_type()
returns trigger
language plpgsql
set search_path to ''
as $$
declare rt text := lower(btrim(coalesce(new.room_type, '')));
declare lt text := lower(btrim(coalesce(new.listing_type, '')));
begin
  if rt in ('entire', 'entire_apartment', 'entire_unit', 'entire_place', 'entire place', 'apartment', 'whole', 'studio') then
    new.listing_type := 'entire_apartment';
  elsif rt in ('private', 'private_room', 'room', 'shared', 'shared_room') then
    new.listing_type := 'room';
  elsif lt in ('shared_room', 'private_room', 'roommate') then
    new.listing_type := 'room';
  elsif lt = 'entire' then
    new.listing_type := 'entire_apartment';
  end if;
  return new;
end $$;

drop trigger if exists listings_type_sync on public.listings;
create trigger listings_type_sync
  before insert or update of room_type, listing_type on public.listings
  for each row execute function public.listings_sync_listing_type();

-- One-time fix of existing rows whose listing_type disagrees with room_type (at authoring time: 1 row,
-- ee767b24-2ec3-48c3-baa2-8209941273da, 77 Commercial St, room_type 'entire', listing_type 'room').
update public.listings
   set listing_type = 'entire_apartment'
 where lower(coalesce(room_type, '')) in ('entire', 'entire_apartment', 'entire_unit', 'entire_place', 'entire place', 'apartment', 'whole', 'studio')
   and listing_type is distinct from 'entire_apartment';
update public.listings
   set listing_type = 'room'
 where lower(coalesce(room_type, '')) in ('private', 'private_room', 'room', 'shared', 'shared_room')
   and listing_type is distinct from 'room';
