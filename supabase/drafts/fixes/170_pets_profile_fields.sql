-- Draft 170 (Dec 7 2026, Errol's approval 11:37 PM ET: pets are a dealbreaker-level factor in every match type).
-- Splits the old single, overloaded profiles.pets text ('has_dogs' / 'have_pets' / 'open_to_pets' / 'no_pets' / 'pet_friendly' / web 'ok' / 'none')
-- into separate facts. profiles.pets and profiles.pet_type are NOT changed or dropped (old app builds keep reading and writing them).
--   has_pets          (a) the person has a pet: true / false / NULL = not answered
--   pet_kinds         (a) which: subset of dog, cat, other. NULL = not answered; '{}' = none / kind not given
--   pets_okay         (b) okay living with pets: yes / no / depends. NULL = not answered
--   pet_allergy       (c) pet allergy: true / false / NULL
--   has_service_animal (d) service or emotional support animal: REUSES the column draft 160 already added (live since Dec 7).
--                     Reconciled Dec 14: draft 170 no longer adds a second service_animal column. Never a pet for any rule; information only.
--   pets_needs_review the person has an old, ambiguous pet answer and is asked to confirm it on their next profile edit
-- Privacy: has_pets / pet_kinds / pets_okay are readable like the existing pets column. pet_allergy, has_service_animal (draft 160) and pets_needs_review
-- are PRIVATE (no SELECT for anyone but the owner, via get_my_profile); roommates see them only through roommate_pet_flags (draft 172).
-- Backfill: only unambiguous facts (has_dogs/has_cats/has_both and a pet_type of cat/dog/other mean "has a pet of that kind"). Nothing else is
-- inferred: 'no_pets' could mean "I have none", "I don't want any" or just the sign-up starter value, so it is left unanswered and flagged.
alter table public.profiles
  add column if not exists has_pets boolean,
  add column if not exists pet_kinds text[],
  add column if not exists pets_okay text,
  add column if not exists pet_allergy boolean,
  add column if not exists pets_needs_review boolean not null default false;

alter table public.profiles drop constraint if exists profiles_pets_okay_check;
alter table public.profiles add constraint profiles_pets_okay_check check (pets_okay is null or pets_okay in ('yes', 'no', 'depends'));
alter table public.profiles drop constraint if exists profiles_pet_kinds_check;
alter table public.profiles add constraint profiles_pet_kinds_check check (pet_kinds is null or pet_kinds <@ array['dog', 'cat', 'other']::text[]);

grant select (has_pets, pet_kinds, pets_okay) on public.profiles to authenticated;
grant insert (has_pets, pet_kinds, pets_okay, pet_allergy, pets_needs_review) on public.profiles to authenticated;
grant update (has_pets, pet_kinds, pets_okay, pet_allergy, pets_needs_review) on public.profiles to authenticated;

-- Backfill (rows with no new answer yet only).
update public.profiles set
  has_pets = true,
  pet_kinds = case pets when 'has_dogs' then array['dog'] when 'has_cats' then array['cat'] when 'has_both' then array['dog', 'cat'] when 'has_other' then array['other'] end
where has_pets is null and pet_kinds is null and pets in ('has_dogs', 'has_cats', 'has_both', 'has_other');

update public.profiles set
  has_pets = true,
  pet_kinds = array[pet_type]
where has_pets is null and pet_kinds is null and pet_type in ('cat', 'dog', 'other');

-- Ask on the next profile edit: every row that has an old pets answer but no confirmed pets_okay.
update public.profiles set pets_needs_review = true
where pets is not null and pets_okay is null and pets_needs_review = false;
