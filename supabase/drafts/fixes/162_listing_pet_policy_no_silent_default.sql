-- Draft 162 (Dec 7 2026): listings.pet_policy no longer defaults to 'no_pets'.
-- The web listing form never wrote pet_policy, so every web listing was stored as 'no_pets' even when the host ticked
-- "Pet-friendly". From now on a listing that doesn't say is NULL (= not specified). Existing rows are NOT changed
-- (the app treats 'no_pets' + a Pet-friendly amenity as pets allowed, see utils/wholeApartment.ts effectivePetPolicy).
-- Rollback: 162_listing_pet_policy_no_silent_default.rollback.sql
ALTER TABLE public.listings ALTER COLUMN pet_policy DROP DEFAULT;
