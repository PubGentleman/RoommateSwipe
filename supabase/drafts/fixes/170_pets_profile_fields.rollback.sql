-- Rollback for draft 170. The old profiles.pets / pet_type columns were never changed, so nothing else needs restoring.
-- has_service_animal belongs to draft 160 (live) and is NOT dropped here.
-- (Any pet answers people gave in the new fields since draft 170 are lost.)
alter table public.profiles drop constraint if exists profiles_pets_okay_check;
alter table public.profiles drop constraint if exists profiles_pet_kinds_check;
alter table public.profiles
  drop column if exists has_pets,
  drop column if exists pet_kinds,
  drop column if exists pets_okay,
  drop column if exists pet_allergy,
  drop column if exists pets_needs_review;
