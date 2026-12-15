\set ON_ERROR_STOP 1
do $$ begin
  if (select avatar_url from users where id='00000000-0000-0000-0000-0000000000c1') <> 'https://x/p1.jpg' then raise exception 'null avatar not backfilled'; end if;
  if (select avatar_url from users where id='00000000-0000-0000-0000-0000000000c2') <> 'https://keep/me.jpg' then raise exception 'existing avatar overwritten'; end if;
  if (select avatar_url from users where id='00000000-0000-0000-0000-0000000000c3') is not null then raise exception 'file path copied'; end if;
  if (select count(*) from private.avatar_backfill_184) <> 1 then raise exception 'record count'; end if;
end $$;
update profiles set photos = array['https://x/new.jpg'] where user_id='00000000-0000-0000-0000-0000000000c2';
update profiles set photos = array['file:///local.jpg'] where user_id='00000000-0000-0000-0000-0000000000c1';
do $$ begin
  if (select avatar_url from users where id='00000000-0000-0000-0000-0000000000c2') <> 'https://x/new.jpg' then raise exception 'trigger did not sync'; end if;
  if (select avatar_url from users where id='00000000-0000-0000-0000-0000000000c1') <> 'https://x/p1.jpg' then raise exception 'trigger copied file path'; end if;
end $$;
select 'ALL 184 CHECKS PASSED';
