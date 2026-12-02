
do $outer$
declare
  lo uuid; hi uuid; u3 uuid; u4 uuid; u5 uuid; u6 uuid;
  out text := ''; q0 bigint := 0; q1 bigint := 0; n bigint; r text; mt text; ms text; mid uuid;
begin
  create or replace function pg_temp.t(label text, expected text, who uuid, role_ text, kind text, stmt text) returns text
  language plpgsql as $f$
  declare n bigint; res text; st text; msg text;
  begin
    begin
      perform set_config('request.jwt.claims', case when who is null then '' else json_build_object('sub', who, 'role', role_)::text end, true);
      execute 'set local role ' || role_;
      if kind = 'q' then execute stmt into n; res := n::text;
      else execute stmt; get diagnostics n = row_count; res := n::text; end if;
      execute 'reset role';
    exception when others then
      get stacked diagnostics st = returned_sqlstate, msg = message_text;
      execute 'reset role';
      res := 'ERR:' || st || ':' || case when msg ilike '%row-level security%' then 'rls' when msg ilike '%permission denied%' then 'perm' when msg ilike 'interest_cards:%' then 'guard' when msg ilike '%violates check constraint%' then 'check' else left(msg,50) end;
    end;
    if expected = 'ERR' then
      return (case when res like 'ERR:%' then 'PASS ' else 'FAIL ' end) || label || ' -> ' || res;
    elsif expected like 'ERR:%' then
      return (case when res like 'ERR:%:' || substr(expected,5) then 'PASS ' else 'FAIL ' end) || label || ' -> ' || res || ' (want ' || expected || ')';
    else
      return (case when res = expected then 'PASS ' else 'FAIL ' end) || label || ' -> ' || res || ' (want ' || expected || ')';
    end if;
  end $f$;

  -- six users, sorted so lo < hi
  select (array_agg(id order by id))[1], (array_agg(id order by id))[2] into lo, hi from (select id from public.users order by created_at limit 2) s;
  select (array_agg(id order by created_at))[3], (array_agg(id order by created_at))[4], (array_agg(id order by created_at))[5], (array_agg(id order by created_at))[6] into u3,u4,u5,u6 from public.users;

  -- ===== DDL under test =====
-- 06b: one match row per pair of users, in either order.
-- matches already has UNIQUE (user_id_1, user_id_2) (ordered), so (A,B) and (B,A) could both exist.
-- Safe only while no pair is duplicated (matches had 0 rows when applied).
create unique index if not exists matches_pair_unique_idx
  on public.matches (least(user_id_1, user_id_2), greatest(user_id_1, user_id_2));


  -- clean slate for these users (transient)
  delete from public.interest_cards where sender_id in (lo,hi,u3,u4,u5,u6) or recipient_id in (lo,hi,u3,u4,u5,u6);
  delete from public.matches where user_id_1 in (lo,hi,u3,u4,u5,u6) or user_id_2 in (lo,hi,u3,u4,u5,u6);
  select count(*) into q0 from net.http_request_queue;
  out := out || 'info exec: check_mutual_match anon=' || has_function_privilege('anon','public.check_mutual_match()','EXECUTE') || ' authenticated=' || has_function_privilege('authenticated','public.check_mutual_match()','EXECUTE') || E'\n';

  -- ===== M: client match inserts =====
  out := out || pg_temp.t('M1 forge mutual match (as user_id_1)','ERR:rls',lo,'authenticated','d',format('insert into public.matches(user_id_1,user_id_2,match_type,status) values (%L,%L,%L,%L)',lo,u3,'mutual','matched')) || E'\n';
  out := out || pg_temp.t('M2 forge super_interest match','ERR:rls',lo,'authenticated','d',format('insert into public.matches(user_id_1,user_id_2,match_type,status) values (%L,%L,%L,%L)',lo,u3,'super_interest','matched')) || E'\n';
  out := out || pg_temp.t('M3 cold thread, me as user_id_1','1',lo,'authenticated','d',format('insert into public.matches(user_id_1,user_id_2,match_type,status) values (%L,%L,%L,%L)',lo,u3,'cold','matched')) || E'\n';
  out := out || pg_temp.t('M4 cold thread, me as user_id_2 (other person is user_id_1)','1',u4,'authenticated','d',format('insert into public.matches(user_id_1,user_id_2,match_type,status) values (%L,%L,%L,%L)',u5,u4,'cold','matched')) || E'\n';
  out := out || pg_temp.t('M5 support thread','1',u6,'authenticated','d',format('insert into public.matches(user_id_1,user_id_2,match_type,status) values (%L,%L,%L,%L)',u6,hi,'support','matched')) || E'\n';
  out := out || pg_temp.t('M6 match between two other people','ERR:rls',u3,'authenticated','d',format('insert into public.matches(user_id_1,user_id_2,match_type,status) values (%L,%L,%L,%L)',hi,u4,'cold','matched')) || E'\n';
  out := out || pg_temp.t('M7 match with myself','ERR',lo,'authenticated','d',format('insert into public.matches(user_id_1,user_id_2,match_type,status) values (%L,%L,%L,%L)',lo,lo,'cold','matched')) || E'\n';
  out := out || pg_temp.t('M8 anon insert match','ERR',null,'anon','d',format('insert into public.matches(user_id_1,user_id_2,match_type,status) values (%L,%L,%L,%L)',lo,u3,'cold','matched')) || E'\n';
  out := out || pg_temp.t('M9 anon select matches','0',null,'anon','q','select count(*) from public.matches') || E'\n';
  out := out || pg_temp.t('M10 duplicate pair same order is rejected by UNIQUE','ERR',lo,'authenticated','d',format('insert into public.matches(user_id_1,user_id_2,match_type,status) values (%L,%L,%L,%L)',lo,u3,'cold','matched')) || E'\n';
  out := out || pg_temp.t('M11 (B,A) reverse-order duplicate of an existing pair is rejected by the 06b pair index','ERR:duplicate%',u3,'authenticated','d',format('insert into public.matches(user_id_1,user_id_2,match_type,status) values (%L,%L,%L,%L)',u3,lo,'cold','matched')) || E'\n';
  delete from public.matches where user_id_1 in (lo,hi,u3,u4,u5,u6) or user_id_2 in (lo,hi,u3,u4,u5,u6);

  -- ===== T1: reciprocal like, lower id likes first =====
  out := out || pg_temp.t('T1a lo likes hi (one-sided)','1',lo,'authenticated','d',format('insert into public.interest_cards(sender_id,recipient_id,action) values (%L,%L,%L)',lo,hi,'like')) || E'\n';
  out := out || pg_temp.t('T1b one-sided like creates no match','0',lo,'authenticated','q','select count(*) from public.matches') || E'\n';
  out := out || pg_temp.t('T1c hi likes lo back (mutual)','1',hi,'authenticated','d',format('insert into public.interest_cards(sender_id,recipient_id,action) values (%L,%L,%L)',hi,lo,'like')) || E'\n';
  select count(*), min(match_type), min(status) into n, mt, ms from public.matches where (user_id_1=lo and user_id_2=hi) or (user_id_1=hi and user_id_2=lo);
  out := out || case when n=1 and mt='mutual' and ms='matched' then 'PASS' else 'FAIL' end || ' T1d one mutual/matched row for the pair -> ' || n || ',' || mt || ',' || ms || E'\n';
  select count(*) into n from public.matches where user_id_1=lo and user_id_2=hi;
  out := out || case when n=1 then 'PASS' else 'FAIL' end || ' T1e stored lo,hi order -> ' || n || E'\n';
  select id into mid from public.matches where user_id_1=lo and user_id_2=hi;
  select count(*) into n from public.notifications where type='match' and user_id in (lo,hi) and (data->>'match_id')=mid::text;
  out := out || case when n=2 then 'PASS' else 'FAIL' end || ' T1f two match notifications (one per user) -> ' || n || E'\n';
  out := out || pg_temp.t('T1g participant sees the match (Messages list)','1',lo,'authenticated','q','select count(*) from public.matches') || E'\n';
  out := out || pg_temp.t('T1h participant reads own match notification','1',hi,'authenticated','q',format('select count(*) from public.notifications where type=%L and user_id=%L',$$match$$,hi)) || E'\n';
  delete from public.interest_cards where sender_id in (lo,hi) and recipient_id in (lo,hi);
  delete from public.notifications where user_id in (lo,hi) and type='match';
  delete from public.matches where user_id_1 in (lo,hi);

  -- ===== T2: reciprocal like, higher id likes first =====
  out := out || pg_temp.t('T2a hi likes lo','1',hi,'authenticated','d',format('insert into public.interest_cards(sender_id,recipient_id,action) values (%L,%L,%L)',hi,lo,'like')) || E'\n';
  out := out || pg_temp.t('T2b lo likes hi back (super_interest)','1',lo,'authenticated','d',format('insert into public.interest_cards(sender_id,recipient_id,action) values (%L,%L,%L)',lo,hi,'super_interest')) || E'\n';
  select count(*), min(match_type) into n, mt from public.matches where (user_id_1=lo and user_id_2=hi) or (user_id_1=hi and user_id_2=lo);
  out := out || case when n=1 and mt='super_interest' then 'PASS' else 'FAIL' end || ' T2c one super_interest row -> ' || n || ',' || mt || E'\n';
  select count(*) into n from public.notifications where type='match' and user_id in (lo,hi);
  out := out || case when n=2 then 'PASS' else 'FAIL' end || ' T2d two notifications -> ' || n || E'\n';
  delete from public.interest_cards where sender_id in (lo,hi) and recipient_id in (lo,hi);
  delete from public.notifications where user_id in (lo,hi) and type='match';
  delete from public.matches where user_id_1 in (lo,hi);

  -- ===== T3: existing cold thread stored in the OTHER order, then mutual =====
  insert into public.matches(user_id_1,user_id_2,match_type,status) values (hi,lo,'cold','matched');
  out := out || pg_temp.t('T3a lo likes hi','1',lo,'authenticated','d',format('insert into public.interest_cards(sender_id,recipient_id,action) values (%L,%L,%L)',lo,hi,'like')) || E'\n';
  out := out || pg_temp.t('T3b hi likes lo back','1',hi,'authenticated','d',format('insert into public.interest_cards(sender_id,recipient_id,action) values (%L,%L,%L)',hi,lo,'like')) || E'\n';
  select count(*), min(match_type) into n, mt from public.matches where (user_id_1=lo and user_id_2=hi) or (user_id_1=hi and user_id_2=lo);
  out := out || case when n=1 and mt='mutual' then 'PASS' else 'FAIL' end || ' T3c no duplicate; cold thread upgraded to mutual -> ' || n || ',' || mt || E'\n';
  delete from public.interest_cards where sender_id in (lo,hi) and recipient_id in (lo,hi);
  delete from public.notifications where user_id in (lo,hi) and type='match';
  delete from public.matches where user_id_1 in (lo,hi) or user_id_2 in (lo,hi);

  -- ===== T4: pass / forge attempts =====
  out := out || pg_temp.t('T4a lo passes hi','1',lo,'authenticated','d',format('insert into public.interest_cards(sender_id,recipient_id,action) values (%L,%L,%L)',lo,hi,'pass')) || E'\n';
  out := out || pg_temp.t('T4b hi (recipient) tries to flip lo''s pass to like','ERR:guard',hi,'authenticated','d',format('update public.interest_cards set action=%L where sender_id=%L and recipient_id=%L','like',lo,hi)) || E'\n';
  out := out || pg_temp.t('T4c hi (recipient) accepts/passes via status only (client shape)','1',hi,'authenticated','d',format('update public.interest_cards set status=%L, responded_at=now() where sender_id=%L and recipient_id=%L','accepted',lo,hi)) || E'\n';
  out := out || pg_temp.t('T4d lo (sender) cannot edit own card (RLS, unchanged)','0',lo,'authenticated','d',format('update public.interest_cards set status=%L where sender_id=%L and recipient_id=%L','accepted',lo,hi)) || E'\n';
  out := out || pg_temp.t('T4e hi likes lo after failed forge','1',hi,'authenticated','d',format('insert into public.interest_cards(sender_id,recipient_id,action) values (%L,%L,%L)',hi,lo,'like')) || E'\n';
  out := out || pg_temp.t('T4f no match (lo passed)','0',lo,'authenticated','q','select count(*) from public.matches') || E'\n';
  out := out || pg_temp.t('T4g service_role may update action (guard skips NULL uid)','1',null,'service_role','d',format('update public.interest_cards set action=%L where sender_id=%L and recipient_id=%L','like',lo,hi)) || E'\n';
  out := out || pg_temp.t('T4h anon cannot insert card','ERR',null,'anon','d',format('insert into public.interest_cards(sender_id,recipient_id,action) values (%L,%L,%L)',lo,u3,'like')) || E'\n';
  select count(*) into q1 from net.http_request_queue;
  out := out || case when q1=q0 then 'PASS' else 'FAIL' end || ' N1 no pg_net request queued by any of this -> before ' || q0 || ' after ' || q1 || E'\n';
  raise exception E'RESULT\n%', out;
end
$outer$;
