-- ROLLBACK for 06 (restores the old policy, constraint and INSERT-only trigger with the original function body).
drop trigger if exists trg_interest_cards_guard_update on public.interest_cards;
drop function if exists public.interest_cards_guard_update();
drop trigger if exists on_interest_card_created on public.interest_cards;
create or replace function public.check_mutual_match()
returns trigger language plpgsql security definer as $$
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
