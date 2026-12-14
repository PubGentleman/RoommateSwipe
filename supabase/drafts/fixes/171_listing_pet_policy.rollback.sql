-- Rollback for draft 171.
alter table public.listings drop constraint if exists listings_home_pet_kinds_check;
alter table public.listings drop column if exists home_pet_kinds;
-- Dec 14 reconcile: the pet_policy default was dropped by draft 162 (LIVE). Do NOT restore it here; only 162's own rollback does that.
-- The one row the draft set to NULL (77 Commercial St) had 'no_pets' before:
update public.listings set pet_policy = 'no_pets' where id = 'ee767b24-2ec3-48c3-baa2-8209941273da' and pet_policy is null;
