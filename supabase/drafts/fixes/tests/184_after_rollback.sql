\set ON_ERROR_STOP 1
do $$ begin
  if (select avatar_url from users where id='00000000-0000-0000-0000-0000000000c1') is not null then raise exception 'rollback did not restore null'; end if;
  if (select avatar_url from users where id='00000000-0000-0000-0000-0000000000c2') <> 'https://x/new.jpg' then raise exception 'rollback touched a non-backfilled row'; end if;
  if exists (select 1 from pg_trigger where tgname='sync_avatar_from_photos') then raise exception 'trigger left'; end if;
end $$;
select 'ROLLBACK CHECKS PASSED';
