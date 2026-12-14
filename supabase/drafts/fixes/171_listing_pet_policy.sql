-- Draft 171 (Dec 7 2026): listing pet policy no longer defaults to "no pets", and pets that live in the home can be stated.
-- Problem: listings.pet_policy defaulted to 'no_pets', so a host who never touched the field (or who ticked the "Pet-friendly" amenity) got
-- "no pets". The live row 77 Commercial St has pet_policy 'no_pets' AND the amenity 'Pet-friendly'.
--   pet_policy      stays one of no_pets / cats_only / dogs_only / cats_and_dogs / all_pets (old app builds keep working);
--                   now NULL = the host has not said. Canonical meaning: all_pets = allowed, cats_and_dogs = allowed for cats and dogs, no_pets = none.
--   home_pet_kinds  pets that live in the home (host or existing roommates): subset of dog, cat, other. NULL = not stated; '{}' = none.
-- The default is dropped (new rows get NULL). Existing rows are only changed where the data contradicts itself ('no_pets' + a
-- "pet friendly" amenity): that one row is set to NULL (unknown), never guessed. The host is asked to confirm on the next listing edit.
-- Already done by draft 162 (live since Dec 7); kept idempotent.
alter table public.listings alter column pet_policy drop default;

alter table public.listings add column if not exists home_pet_kinds text[];
alter table public.listings drop constraint if exists listings_home_pet_kinds_check;
alter table public.listings add constraint listings_home_pet_kinds_check check (home_pet_kinds is null or home_pet_kinds <@ array['dog', 'cat', 'other']::text[]);

update public.listings
   set pet_policy = null
 where pet_policy = 'no_pets'
   and exists (select 1 from unnest(coalesce(amenities, '{}'::text[])) a where a ~* 'pet' and a !~* 'no.?pet');
