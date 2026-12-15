-- Rollback for draft 184: drop the sync trigger and put avatar_url back to its recorded old value (null)
-- for exactly the ids the backfill touched, and only if it still holds the backfilled value.
begin;
drop trigger if exists sync_avatar_from_photos on public.profiles;
drop function if exists private.trg_sync_avatar_from_photos();
update public.users u set avatar_url = b.old_avatar_url
  from private.avatar_backfill_184 b
 where u.id = b.user_id and u.avatar_url = b.new_avatar_url;
select user_id from private.avatar_backfill_184 order by user_id; -- ids restored (keep this output)
drop table if exists private.avatar_backfill_184;
commit;
