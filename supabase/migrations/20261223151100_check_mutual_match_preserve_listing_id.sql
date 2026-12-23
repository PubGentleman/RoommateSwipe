-- Preserve listing_id from either side's interest_card when check_mutual_match creates/updates a match.
-- Fixes Room B / listing inquiry accepts producing matches with listing_id = null.
CREATE OR REPLACE FUNCTION public.check_mutual_match()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  reverse_exists boolean;
  existing_id uuid;
  new_match_id uuid;
  mtype text;
  v_reverse_score integer;
  v_score integer;
  v_reverse_listing_id uuid;
  v_listing_id uuid;
begin
  if new.action in ('like', 'super_interest') then
    select true, ic.compatibility_score, ic.listing_id
      into reverse_exists, v_reverse_score, v_reverse_listing_id
      from public.interest_cards ic
     where ic.sender_id = new.recipient_id and ic.recipient_id = new.sender_id and ic.action in ('like', 'super_interest')
     order by (ic.listing_id is not null) desc, ic.created_at desc
     limit 1;
    reverse_exists := coalesce(reverse_exists, false);

    if reverse_exists then
      v_score := case
        when new.compatibility_score is not null and v_reverse_score is not null then round((new.compatibility_score + v_reverse_score) / 2.0)::integer
        else coalesce(new.compatibility_score, v_reverse_score) end;
      v_listing_id := coalesce(new.listing_id, v_reverse_listing_id);
      mtype := case when new.action = 'super_interest' then 'super_interest' else 'mutual' end;
      select id into existing_id from public.matches
       where (user_id_1 = new.sender_id and user_id_2 = new.recipient_id) or (user_id_1 = new.recipient_id and user_id_2 = new.sender_id)
       limit 1;
      if existing_id is not null then
        update public.matches set status = 'matched',
               match_type = case when match_type = 'cold' then mtype else match_type end,
               compatibility_score = coalesce(v_score, compatibility_score),
               listing_id = coalesce(public.matches.listing_id, v_listing_id)
         where id = existing_id;
        new_match_id := existing_id;
      else
        new_match_id := gen_random_uuid();
        insert into public.matches (id, user_id_1, user_id_2, match_type, status, compatibility_score, listing_id)
        values (new_match_id, least(new.sender_id, new.recipient_id), greatest(new.sender_id, new.recipient_id), mtype, 'matched', v_score, v_listing_id)
        on conflict (user_id_1, user_id_2) do update set status = 'matched',
               compatibility_score = coalesce(excluded.compatibility_score, public.matches.compatibility_score),
               listing_id = coalesce(public.matches.listing_id, excluded.listing_id)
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
$function$;
