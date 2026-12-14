-- Rollback for draft 162: restore the old column default. Rows saved with NULL meanwhile stay NULL.
ALTER TABLE public.listings ALTER COLUMN pet_policy SET DEFAULT 'no_pets'::text;
