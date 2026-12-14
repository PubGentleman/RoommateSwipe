-- Rollback for draft 180: restore the exact old room_type / property_type values from the backup, then drop it.
begin;
update public.listings l
   set room_type = b.room_type,
       property_type = b.property_type
  from private.listing_kinds_backup_180 b
 where b.listing_id = l.id;
drop table if exists private.listing_kinds_backup_180;
commit;
