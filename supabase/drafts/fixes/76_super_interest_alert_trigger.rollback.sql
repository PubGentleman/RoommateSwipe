-- Rollback for draft 76. Removes the alert trigger and the direct-insert guard. Notifications already written stay.
BEGIN;
DROP TRIGGER IF EXISTS interest_cards_super_interest_alert ON public.interest_cards;
DROP FUNCTION IF EXISTS public.interest_cards_super_interest_alert();
DROP TRIGGER IF EXISTS interest_cards_super_interest_guard ON public.interest_cards;
DROP FUNCTION IF EXISTS public.interest_cards_super_interest_guard();
COMMIT;
