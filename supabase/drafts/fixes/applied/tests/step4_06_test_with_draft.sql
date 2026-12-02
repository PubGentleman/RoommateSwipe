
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
-- DRAFT 06 - NOT APPLIED. Fixes: mutual-match creation from the client failing ~half the time, cold-message/inquiry matches,
-- support-thread creation, duplicate pair rows.
-- Verified live (read-only, Dec 2 2026):
--   matches INSERT policy "Users can create matches" WITH CHECK (auth.uid() = user_id_1)   <- fails whenever the lower UUID is the other person
--   matches CHECK match_type IN ('mutual','super_interest','cold')                           <- the app inserts match_type 'support' (support chat) -> always fails
--   matches UNIQUE (user_id_1, user_id_2) (ordered pair, so (A,B) and (B,A) can both exist)
--   interest_cards UNIQUE (sender_id, recipient_id); trigger on_interest_card_created = AFTER INSERT only -> check_mutual_match()
--   check_mutual_match(): creates the match (least/greatest ordering) + 2 notifications on a reciprocal like.
-- Client side (already changed in this branch): acceptInterestCard no longer upserts `matches`; it records the reverse like and lets the
-- trigger create the match. sendColdMessage / startListingInquiry keep inserting 'cold' matches (valid under old and new policy).
-- Additive + idempotent. Rollback: 06_matches_accept_path.rollback.sql

-- 1) A participant can create a 1:1 thread (cold message, listing inquiry, support) but can NOT forge a mutual / super_interest match:
--    those types come only from the SECURITY DEFINER trigger.
drop policy if exists "Users can create matches" on public.matches;
create policy "Users can create matches" on public.matches
  for insert to authenticated
  with check (
    (select auth.uid()) in (user_id_1, user_id_2)
    and user_id_1 <> user_id_2
    and match_type in ('cold', 'support')
  );

-- 2) allow the 'support' match type the support chat uses
do $ddl$
declare c text;
begin
  for c in select conname from pg_constraint
           where conrelid = 'public.matches'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%match_type%' loop
    execute format('alter table public.matches drop constraint %I', c);
  end loop;
  alter table public.matches add constraint matches_match_type_check
    check (match_type = any (array['mutual'::text, 'super_interest'::text, 'cold'::text, 'support'::text]));
end $ddl$;

-- 3) check_mutual_match: reuse an existing thread between the pair in EITHER order (no duplicate (B,A) row). (v1 also claimed to fire on
--    pass->like updates; removed in v2, see below.)
create or replace function public.check_mutual_match()
returns trigger
language plpgsql security definer
set search_path = public
as $ddl$
declare
  reverse_exists boolean;
  existing_id uuid;
  new_match_id uuid;
  mtype text;
begin
  if new.action in ('like', 'super_interest') then
    select exists(
      select 1 from public.interest_cards
      where sender_id = new.recipient_id and recipient_id = new.sender_id and action in ('like', 'super_interest')
    ) into reverse_exists;

    if reverse_exists then
      mtype := case when new.action = 'super_interest' then 'super_interest' else 'mutual' end;
      select id into existing_id from public.matches
       where (user_id_1 = new.sender_id and user_id_2 = new.recipient_id) or (user_id_1 = new.recipient_id and user_id_2 = new.sender_id)
       limit 1;
      if existing_id is not null then
        -- do not downgrade a mutual/super_interest thread; an existing 'cold' thread becomes the mutual one
        update public.matches set status = 'matched',
               match_type = case when match_type = 'cold' then mtype else match_type end
         where id = existing_id;
        new_match_id := existing_id;
      else
        new_match_id := gen_random_uuid();
        insert into public.matches (id, user_id_1, user_id_2, match_type, status)
        values (new_match_id, least(new.sender_id, new.recipient_id), greatest(new.sender_id, new.recipient_id), mtype, 'matched')
        on conflict (user_id_1, user_id_2) do update set status = 'matched'
        returning id into new_match_id;
      end if;

      insert into public.notifications (user_id, type, title, body, data)
      values
        (new.sender_id, 'match', 'New Match!', 'You matched with someone!', jsonb_build_object('match_id', new_match_id, 'other_user_id', new.recipient_id)),
        (new.recipient_id, 'match', 'New Match!', 'You matched with someone!', jsonb_build_object('match_id', new_match_id, 'other_user_id', new.sender_id));
    end if;
  end if;
  return new;
end;
$ddl$;

-- v2 change (Dec 2, 2026): v1 also fired this trigger on UPDATE OF action. The only UPDATE policy on interest_cards is "Recipients can
-- update interest cards" (recipient_id = auth.uid()), so the only client that could ever fire it is the RECIPIENT editing the SENDER's
-- card: that would let someone who liked you flip your 'pass' to 'like' and force a mutual match. Senders cannot update their own
-- cards at all (RLS), so there is no legitimate pass->like update path. The trigger therefore stays INSERT-only, exactly like before.
drop trigger if exists on_interest_card_created on public.interest_cards;
create trigger on_interest_card_created
  after insert on public.interest_cards
  for each row execute function public.check_mutual_match();

-- 4) Guard (closes a hole that exists today): a recipient may mark a card accepted/passed (status, responded_at) but must not rewrite
--    the sender's action or the pair. Without this a recipient could flip the sender's 'pass' to 'like' and then like back to force a match.
--    Service role / SQL editor (auth.uid() IS NULL) are not restricted. The client only updates status/responded_at.
create or replace function public.interest_cards_guard_update()
returns trigger
language plpgsql
set search_path = public
as $ddl$
begin
  if (select auth.uid()) is null then return new; end if;
  if new.action is distinct from old.action
     or new.sender_id is distinct from old.sender_id
     or new.recipient_id is distinct from old.recipient_id then
    raise exception 'interest_cards: action, sender_id and recipient_id cannot be changed' using errcode = '42501';
  end if;
  return new;
end;
$ddl$;
drop trigger if exists trg_interest_cards_guard_update on public.interest_cards;
create trigger trg_interest_cards_guard_update before update on public.interest_cards
  for each row execute function public.interest_cards_guard_update();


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
  out := out || pg_temp.t('M11 (B,A) reverse-order duplicate of an existing pair (known gap: allowed, see report)','1',u3,'authenticated','d',format('insert into public.matches(user_id_1,user_id_2,match_type,status) values (%L,%L,%L,%L)',u3,lo,'cold','matched')) || E'\n';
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
