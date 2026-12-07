-- Draft 76: deliver the Super Interest alert server-side (feature-verification-1202.md D5.2 / D5.4).
-- The app inserted the recipient's notification from the client, but notifications INSERT is service-only (42501),
-- so the alert was never delivered. This AFTER INSERT trigger on interest_cards (action = 'super_interest') writes it.
-- Also closes the free-unlimited hole: a client can no longer INSERT action = 'super_interest' directly; the only writer
-- is public.send_super_interest (draft 75, SECURITY DEFINER). Apply AFTER draft 75.
BEGIN;

CREATE OR REPLACE FUNCTION public.interest_cards_super_interest_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  -- NOT security definer: current_user is the caller's role (authenticated/anon from the client, postgres inside a definer RPC).
  IF NEW.action = 'super_interest' AND current_user IN ('anon', 'authenticated') THEN
    RAISE EXCEPTION 'Send Super Interests from the Super Interest button.' USING errcode = '42501';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.interest_cards_super_interest_guard() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS interest_cards_super_interest_guard ON public.interest_cards;
CREATE TRIGGER interest_cards_super_interest_guard BEFORE INSERT ON public.interest_cards
  FOR EACH ROW EXECUTE FUNCTION public.interest_cards_super_interest_guard();

CREATE OR REPLACE FUNCTION public.interest_cards_super_interest_alert() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.action = 'super_interest' THEN
    INSERT INTO public.notifications (user_id, type, title, body, data)
    VALUES (NEW.recipient_id, 'super_interest', 'Super Interest!', 'Someone sent you a Super Interest.',
            jsonb_build_object('sender_id', NEW.sender_id, 'interest_card_id', NEW.id));
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.interest_cards_super_interest_alert() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS interest_cards_super_interest_alert ON public.interest_cards;
CREATE TRIGGER interest_cards_super_interest_alert AFTER INSERT ON public.interest_cards
  FOR EACH ROW EXECUTE FUNCTION public.interest_cards_super_interest_alert();

COMMIT;
