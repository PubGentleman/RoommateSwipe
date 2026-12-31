\set ON_ERROR_STOP on
create function public.assert_true(ok boolean, label text) returns void language plpgsql as $$
begin
 if ok is distinct from true then raise exception 'FAILED: %',label; end if;
 raise notice 'ok: %',label;
end $$;
grant execute on function public.assert_true(boolean,text) to authenticated;

create function public.as_user(n int) returns void language sql as $$
 select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-' || lpad(n::text,12,'0'),false);
 select set_config('request.jwt.claim.role','authenticated',false);
$$;
grant execute on function public.as_user(int) to authenticated;

-- Before the draft: first inserts work; duplicate DO UPDATE fails; client DO NOTHING works.
select public.as_user(2);
set role authenticated;
do $$
declare n int; failed boolean;
begin
 insert into public.message_reactions(message_id,user_id,emoji) values ('30000000-0000-0000-0000-000000000001',auth.uid(),'a')
   on conflict(message_id,user_id,emoji) do update set emoji=excluded.emoji;
 insert into public.group_listing_likes(group_id,listing_id,user_id) values ('10000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001',auth.uid())
   on conflict(group_id,listing_id,user_id) do update set listing_id=excluded.listing_id;
 insert into public.group_shortlist(preformed_group_id,listing_id,added_by) values ('10000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001',auth.uid())
   on conflict(preformed_group_id,listing_id) do update set added_by=excluded.added_by;

 failed:=false;
 begin
  insert into public.message_reactions(message_id,user_id,emoji) values ('30000000-0000-0000-0000-000000000001',auth.uid(),'a')
   on conflict(message_id,user_id,emoji) do update set emoji=excluded.emoji;
 exception when insufficient_privilege then failed:=true; end;
 perform public.assert_true(failed,'old duplicate reaction fails');

 failed:=false;
 begin
  insert into public.group_listing_likes(group_id,listing_id,user_id) values ('10000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001',auth.uid())
   on conflict(group_id,listing_id,user_id) do update set listing_id=excluded.listing_id;
 exception when insufficient_privilege then failed:=true; end;
 perform public.assert_true(failed,'old duplicate group like fails');

 failed:=false;
 begin
  insert into public.group_shortlist(preformed_group_id,listing_id,added_by) values ('10000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001',auth.uid())
   on conflict(preformed_group_id,listing_id) do update set added_by=excluded.added_by;
 exception when insufficient_privilege then failed:=true; end;
 perform public.assert_true(failed,'old duplicate shortlist fails');

 insert into public.message_reactions(message_id,user_id,emoji) values ('30000000-0000-0000-0000-000000000001',auth.uid(),'a')
   on conflict(message_id,user_id,emoji) do nothing;
 insert into public.group_listing_likes(group_id,listing_id,user_id) values ('10000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001',auth.uid())
   on conflict(group_id,listing_id,user_id) do nothing;
 insert into public.group_shortlist(preformed_group_id,listing_id,added_by) values ('10000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001',auth.uid())
   on conflict(preformed_group_id,listing_id) do nothing;
 perform public.assert_true((select count(*) from public.message_reactions)=1 and (select count(*) from public.group_listing_likes)=1 and (select count(*) from public.group_shortlist)=1,'new duplicates succeed without duplicating rows');
end $$;
reset role;

\ir 01_toggle_update_policies.sql

do $$
declare r record;
begin
 for r in
   select i.tablename, pg_get_expr(ip.polwithcheck,ip.polrelid) as ins,
          pg_get_expr(up.polwithcheck,up.polrelid) as upd_check,
          pg_get_expr(up.polqual,up.polrelid) as upd_using
   from pg_policies i
   join pg_policy ip on ip.polrelid=('public.'||i.tablename)::regclass and ip.polname=i.policyname
   join pg_policy up on up.polrelid=ip.polrelid and up.polname=i.tablename||'_update_matching_insert'
   where i.schemaname='public' and i.cmd='INSERT'
 loop
   perform public.assert_true(r.ins=r.upd_check and r.ins=r.upd_using,r.tablename||' update mirrors insert');
 end loop;
 perform public.assert_true((select count(*) from pg_policies where schemaname='public' and cmd='UPDATE')=3,'three update policies');
end $$;

set role authenticated;
do $$
declare n int; failed boolean; actor int;
begin
 perform public.as_user(2);
 update public.message_reactions set emoji=emoji; get diagnostics n=row_count;
 perform public.assert_true(n=1,'reaction owner can update');
 update public.group_listing_likes set listing_id=listing_id; get diagnostics n=row_count;
 perform public.assert_true(n=1,'joined member can update own like');
 update public.group_shortlist set notes='member'; get diagnostics n=row_count;
 perform public.assert_true(n=1,'joined member can update shortlist');

 foreach actor in array array[3,4] loop
   perform public.as_user(actor);
   update public.message_reactions set emoji='changed'; get diagnostics n=row_count;
   perform public.assert_true(n=0,'non-owner '||actor||' cannot update reaction');
   update public.group_listing_likes set listing_id=listing_id; get diagnostics n=row_count;
   perform public.assert_true(n=0,'non-member '||actor||' cannot update like');
   update public.group_shortlist set notes='unauthorized'; get diagnostics n=row_count;
   perform public.assert_true(n=0,'non-member '||actor||' cannot update shortlist');

   failed:=false;
   begin
    insert into public.group_listing_likes(group_id,listing_id,user_id)
     values ('10000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000002',auth.uid())
     on conflict(group_id,listing_id,user_id) do nothing;
   exception when insufficient_privilege then failed:=true; end;
   perform public.assert_true(failed,'non-member cannot insert like');

   failed:=false;
   begin
    insert into public.group_shortlist(preformed_group_id,listing_id,added_by)
     values ('10000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000002',auth.uid())
     on conflict(preformed_group_id,listing_id) do nothing;
   exception when insufficient_privilege then failed:=true; end;
   perform public.assert_true(failed,'non-member cannot insert shortlist');
 end loop;

 perform public.as_user(1);
 update public.group_listing_likes set listing_id=listing_id; get diagnostics n=row_count;
 perform public.assert_true(n=0,'group lead cannot update another user like');
 update public.message_reactions set emoji='changed'; get diagnostics n=row_count;
 perform public.assert_true(n=0,'conversation peer cannot update another user reaction');
 update public.group_shortlist set notes='lead'; get diagnostics n=row_count;
 perform public.assert_true(n=1,'group lead can update shortlist');

 perform public.as_user(2);
 failed:=false;
 begin update public.group_shortlist set preformed_group_id='10000000-0000-0000-0000-000000000002';
 exception when insufficient_privilege then failed:=true; end;
 perform public.assert_true(failed,'cannot move shortlist to another group');

 failed:=false;
 begin update public.group_listing_likes set user_id='00000000-0000-0000-0000-000000000001';
 exception when insufficient_privilege then failed:=true; end;
 perform public.assert_true(failed,'cannot reassign like');

 failed:=false;
 begin update public.message_reactions set user_id='00000000-0000-0000-0000-000000000001';
 exception when insufficient_privilege then failed:=true; end;
 perform public.assert_true(failed,'cannot reassign reaction');
end $$;
reset role;

-- A former member cannot update even their own previous rows.
update public.preformed_group_members set status='declined' where user_id='00000000-0000-0000-0000-000000000002';
select public.as_user(2);
set role authenticated;
do $$ declare n int; begin
 update public.group_listing_likes set listing_id=listing_id; get diagnostics n=row_count;
 perform public.assert_true(n=0,'former member cannot update like');
 update public.group_shortlist set notes='former'; get diagnostics n=row_count;
 perform public.assert_true(n=0,'former member cannot update shortlist');
 delete from public.message_reactions where user_id=auth.uid(); get diagnostics n=row_count;
 perform public.assert_true(n=1,'owner can remove reaction');
 delete from public.group_listing_likes where user_id=auth.uid(); get diagnostics n=row_count;
 perform public.assert_true(n=1,'owner can remove like');
end $$;
reset role;

\ir 01_toggle_update_policies.rollback.sql
select public.assert_true((select count(*) from pg_policies where schemaname='public' and cmd='UPDATE')=0,'rollback removes update policies');
