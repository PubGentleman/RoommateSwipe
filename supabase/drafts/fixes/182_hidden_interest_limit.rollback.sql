-- Rollback for draft 182 (hidden 50 / rolling 24h "I'm Interested" limit). NOT APPLIED.
-- Note: draft 161 no longer carries its own 20/day check, so after this rollback there is no server cap at all.
BEGIN;
DROP TRIGGER IF EXISTS interest_cards_hidden_limit ON public.interest_cards;
DROP TRIGGER IF EXISTS apartment_inquiries_hidden_limit ON public.apartment_inquiries;
DROP FUNCTION IF EXISTS public._enforce_hidden_interest_limit();
DROP FUNCTION IF EXISTS public.renter_interest_count_24h(uuid);
DROP INDEX IF EXISTS public.interest_cards_sender_created_idx;
DROP INDEX IF EXISTS public.apartment_inquiries_renter_created_idx;
COMMIT;
