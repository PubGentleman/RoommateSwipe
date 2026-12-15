-- Rollback for 196_verification_badges_read.sql (DRAFT, NOT APPLIED). Drops the read-only badge function. Changes no data.
drop function if exists public.get_verification_badges(uuid[]);
