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
do $$
declare c text;
begin
  for c in select conname from pg_constraint
           where conrelid = 'public.matches'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%match_type%' loop
    execute format('alter table public.matches drop constraint %I', c);
  end loop;
  alter table public.matches add constraint matches_match_type_check
    check (match_type = any (array['mutual'::text, 'super_interest'::text, 'cold'::text, 'support'::text]));
end $$;

-- 3) check_mutual_match: reuse an existing thread between the pair in EITHER order (no duplicate (B,A) row). (v1 also claimed to fire on
--    pass->like updates; removed in v2, see below.)
create or replace function public.check_mutual_match()
returns trigger
language plpgsql security definer
set search_path = public
as $$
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
$$;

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
as $$
begin
  if (select auth.uid()) is null then return new; end if;
  if new.action is distinct from old.action
     or new.sender_id is distinct from old.sender_id
     or new.recipient_id is distinct from old.recipient_id then
    raise exception 'interest_cards: action, sender_id and recipient_id cannot be changed' using errcode = '42501';
  end if;
  return new;
end;
$$;
drop trigger if exists trg_interest_cards_guard_update on public.interest_cards;
create trigger trg_interest_cards_guard_update before update on public.interest_cards
  for each row execute function public.interest_cards_guard_update();
