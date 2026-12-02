# Step 4 / draft 06 BEFORE (match trigger + matches policy), Wed Dec 2, 2026 ET. Authorized pt267u ("Go"). Only draft 06 (as v2, see below).

## Live state (read-only)
- matches: INSERT "Users can create matches" (roles public, WITH CHECK auth.uid() = user_id_1) => a client can insert a `mutual` / `super_interest` match with itself as user_id_1 (forged match; self-match also allowed). CHECK match_type IN (mutual, super_interest, cold) (no 'support'). UNIQUE (user_id_1, user_id_2) ordered pair. SELECT / UPDATE: participants. 0 rows.
- interest_cards: 173 rows (seed). UNIQUE (sender_id, recipient_id); action CHECK like/pass/super_interest. Policies: INSERT sender = auth.uid(); SELECT sender or recipient; UPDATE "Recipients can update interest cards" (recipient only, no column limit). Only trigger: on_interest_card_created AFTER INSERT -> check_mutual_match().
- check_mutual_match(): SECURITY DEFINER, NO search_path set; inserts match with least/greatest ids ON CONFLICT DO UPDATE, then 2 notifications (type 'match'). ACL after step 2: postgres + service_role only (anon / authenticated / PUBLIC have no EXECUTE). notifications INSERT policy is service_role only, but the definer owner (postgres) bypasses RLS.
- No function in public calls net.http_* / pg_net; net.http_request_queue count 0. No trigger on notifications or matches (so no push / webhook on match creation until draft 11).
- Counts: auth.users 395, users 393, profiles 241, subscriptions 393, listings 1; matches 0, messages 0, notifications 108.

## Role / EXECUTE audit
- The new INSERT policy `to authenticated` calls NO function (plain column checks), so no EXECUTE issue (unlike draft 03 v1).
- check_mutual_match is only a trigger function: EXECUTE is not checked when a trigger fires (proved again below: reciprocal likes by role `authenticated` create the match although authenticated has no EXECUTE). `create or replace` keeps the step-2 ACL (verified in the test: authenticated=false, anon=false).
- The new guard trigger function interest_cards_guard_update is SECURITY INVOKER, calls no other function except auth.uid().

## CHANGE TO THE DRAFT (v2): found while reviewing
v1 also made the trigger fire on UPDATE OF action. The only UPDATE policy on interest_cards belongs to the RECIPIENT, so the only client that could ever fire it is the recipient editing the SENDER's card (pass -> like) and forcing a match. The baseline test proves this hole ALREADY exists today (T4b/T4f: recipient flips the sender's 'pass' to 'like', then likes back, and a match is created with no consent from the sender). v2 keeps the trigger INSERT-only and adds a small BEFORE UPDATE guard (`trg_interest_cards_guard_update`): action / sender_id / recipient_id cannot be changed by a signed-in user (service role may). The client only updates status / responded_at (checked in discoverService), so legitimate paths are unaffected. v1 kept at fixes/applied/06_matches_accept_path.v1-original.sql.

## Tests (always-aborting transactions, transient fixtures, roles anon / authenticated with simulated claims / service_role; scripts in fixes/applied/tests/step4_06_*)
- BASELINE (current live): hole evidence: forged `mutual` match insert allowed (M1), self-match allowed (M7), 'support' match type rejected by CHECK (M5), cold thread stored in the other order produces a duplicate pair row (T3c: 2 rows), recipient can flip a pass and force a match (T4b, T4f). Reciprocal-like trigger itself works for role authenticated in both UUID orders (T1, T2) with 2 notifications each. No pg_net request queued.
- WITH DRAFT v2 inside the transaction: 33 / 33 checks pass (forged mutual / super_interest denied; cold insert works with me as user_id_1 and as user_id_2; support works; match between two other people denied; self-match denied; anon denied; reciprocal likes in both orders create exactly one match with least/greatest ids + 2 notifications; existing cold thread in the other order is upgraded, no duplicate; forge-flip denied, status-only update works; service role may still update; no pg_net request).
- Nothing persisted (rows re-read: 0 matches, 173 cards, 108 notifications, 0 messages).

## Known gap, reported not fixed (needs a decision, not in the draft)
UNIQUE(user_id_1, user_id_2) is ordered, so a client can still insert a cold thread (B,A) next to an existing (A,B) (test M11 allows it). The repo's sendColdMessage looks up either order first, and the trigger reuses either order, so normal flows do not duplicate; a race could. A unique index on (least(user_id_1,user_id_2), greatest(...)) would close it; matches is empty so it is safe to add later as a follow-up (06b).
Also residual: participants may UPDATE any column of their match (e.g. change match_type of a cold thread to 'mutual'); cosmetic until matches carry value.

## Exact rollback (= fixes/06_matches_accept_path.rollback.sql, v2 version)
```sql
drop trigger if exists trg_interest_cards_guard_update on public.interest_cards;
drop function if exists public.interest_cards_guard_update();
drop trigger if exists on_interest_card_created on public.interest_cards;
create or replace function public.check_mutual_match() returns trigger language plpgsql security definer as $$
declare reverse_exists boolean; new_match_id uuid;
begin
  if new.action = 'like' or new.action = 'super_interest' then
    select exists(select 1 from public.interest_cards where sender_id = new.recipient_id and recipient_id = new.sender_id and action in ('like','super_interest')) into reverse_exists;
    if reverse_exists then
      new_match_id := gen_random_uuid();
      insert into public.matches (id, user_id_1, user_id_2, match_type, status)
      values (new_match_id, least(new.sender_id, new.recipient_id), greatest(new.sender_id, new.recipient_id),
              case when new.action = 'super_interest' then 'super_interest' else 'mutual' end, 'matched')
      on conflict (user_id_1, user_id_2) do update set status = 'matched';
      insert into public.notifications (user_id, type, title, body, data) values
        (new.sender_id, 'match', 'New Match!', 'You matched with someone!', jsonb_build_object('match_id', new_match_id, 'other_user_id', new.recipient_id)),
        (new.recipient_id, 'match', 'New Match!', 'You matched with someone!', jsonb_build_object('match_id', new_match_id, 'other_user_id', new.sender_id));
    end if;
  end if;
  return new;
end; $$;
create trigger on_interest_card_created after insert on public.interest_cards for each row execute function public.check_mutual_match();
alter table public.matches drop constraint if exists matches_match_type_check;
alter table public.matches add constraint matches_match_type_check check (match_type = any (array['mutual'::text, 'super_interest'::text, 'cold'::text]));
drop policy if exists "Users can create matches" on public.matches;
create policy "Users can create matches" on public.matches for insert to public with check (auth.uid() = user_id_1);
```
(Restores the exact live definition above; the function ACL stays postgres + service_role since `create or replace` keeps grants.)
