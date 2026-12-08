-- Draft 81: message length limit + send rate limit, enforced by the database (fix list Dec 7 2026, item 4).
-- Same numbers as the app (utils/messageLimits.ts): 2,000 characters; 20 messages a minute and 200 an hour per sender.
-- Applies to 1:1 chat (public.messages) and group chat (public.group_messages).
--   * CHECK messages_content_length / group_messages_content_length: char_length(content) <= 2000 (every message type).
--   * CHECK messages_text_not_blank / group_messages_text_not_blank: a text message cannot be empty or only spaces.
--   * BEFORE INSERT trigger messages_rate_limit / group_messages_rate_limit: only for signed-in callers sending as themselves
--     (auth.uid() = sender_id) who are not staff (private.is_staff). Server code (service role, auth.uid() null) and system/support rows skip it.
--     The trigger also pins created_at to now() for those callers so a back-dated row cannot dodge the count.
--     Error text contains "too fast" (the app maps it), errcode P0001.
--   * Index (sender_id, created_at) on both tables keeps the count cheap.
-- Production today: 0 rows in both tables, so the CHECKs validate instantly.
BEGIN;

ALTER TABLE public.messages
  ADD CONSTRAINT messages_content_length CHECK (char_length(content) <= 2000),
  ADD CONSTRAINT messages_text_not_blank CHECK (coalesce(message_type, 'text') <> 'text' OR btrim(content) <> '');
ALTER TABLE public.group_messages
  ADD CONSTRAINT group_messages_content_length CHECK (char_length(content) <= 2000),
  ADD CONSTRAINT group_messages_text_not_blank CHECK (coalesce(message_type, 'text') <> 'text' OR btrim(content) <> '');

CREATE INDEX IF NOT EXISTS idx_messages_sender_created ON public.messages (sender_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_group_messages_sender_created ON public.group_messages (sender_id, created_at DESC);

CREATE OR REPLACE FUNCTION private.message_rate_limit()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_minute int;
  v_hour int;
BEGIN
  IF v_uid IS NULL OR NEW.sender_id IS DISTINCT FROM v_uid THEN RETURN NEW; END IF;
  IF private.is_staff(v_uid) THEN RETURN NEW; END IF;  -- staff = public.admin_users
  NEW.created_at := now();
  -- one sender at a time, so two parallel inserts cannot both slip under the limit
  PERFORM pg_advisory_xact_lock(hashtextextended('message_rate:' || v_uid::text, 0));
  IF TG_TABLE_NAME = 'messages' THEN
    SELECT count(*) FILTER (WHERE m.created_at > now() - interval '1 minute'), count(*)
      INTO v_minute, v_hour
      FROM public.messages m WHERE m.sender_id = v_uid AND m.created_at > now() - interval '1 hour';
  ELSE
    SELECT count(*) FILTER (WHERE m.created_at > now() - interval '1 minute'), count(*)
      INTO v_minute, v_hour
      FROM public.group_messages m WHERE m.sender_id = v_uid AND m.created_at > now() - interval '1 hour';
  END IF;
  IF v_minute >= 20 THEN
    RAISE EXCEPTION 'You are sending messages too fast. Please wait a minute and try again.' USING errcode = 'P0001';
  END IF;
  IF v_hour >= 200 THEN
    RAISE EXCEPTION 'You are sending messages too fast. You can send up to 200 messages an hour.' USING errcode = 'P0001';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.message_rate_limit() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER messages_rate_limit BEFORE INSERT ON public.messages
  FOR EACH ROW EXECUTE FUNCTION private.message_rate_limit();
CREATE TRIGGER group_messages_rate_limit BEFORE INSERT ON public.group_messages
  FOR EACH ROW EXECUTE FUNCTION private.message_rate_limit();

COMMIT;
