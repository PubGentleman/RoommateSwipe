-- Always-aborting live test for draft 83 (chat storage scope). Success = FIX83_ALL_PASSED.
BEGIN;
\i fixlist_test_prelude.sql
INSERT INTO public.matches (user_id_1, user_id_2, match_type, status) VALUES ((SELECT id FROM _ids WHERE k='a'), (SELECT id FROM _ids WHERE k='b'), 'mutual', 'matched');
INSERT INTO _ids SELECT 'm', id FROM public.matches WHERE user_id_1 = (SELECT id FROM _ids WHERE k='a');
INSERT INTO public.matches (user_id_1, user_id_2, match_type, status) VALUES ((SELECT id FROM _ids WHERE k='c'), (SELECT id FROM _ids WHERE k='d'), 'mutual', 'matched');
INSERT INTO _ids SELECT 'm2', id FROM public.matches WHERE user_id_1 = (SELECT id FROM _ids WHERE k='c');
CREATE OR REPLACE FUNCTION pg_temp.put(p_bucket text, p_name text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO storage.objects (bucket_id, name, owner) VALUES (p_bucket, p_name, auth.uid());
  RETURN 'ok';
EXCEPTION WHEN OTHERS THEN RETURN 'ERR:' || SQLSTATE;
END $$;
CREATE OR REPLACE FUNCTION pg_temp.seen(p_bucket text, p_like text) RETURNS int LANGUAGE sql AS $$
  SELECT count(*)::int FROM storage.objects WHERE bucket_id = p_bucket AND name LIKE p_like $$;

-- baseline: stranger C writes into A's chat folder and into A/B's voice folder
SELECT pg_temp.as_user('c'); SET LOCAL ROLE authenticated;
DO $$ BEGIN
  PERFORM pg_temp.ok(pg_temp.put('chat-attachments', pg_temp.uid('a') || '/planted.jpg') = 'ok'
              AND pg_temp.put('chat-media', 'voice-messages/' || pg_temp.uid('m') || '/voice_x_1.m4a') = 'ok',
              'B0 baseline: a stranger can upload into another user''s chat folders (E1.18 reproduced)');
END $$;
RESET ROLE; SELECT pg_temp.as_setup();
-- storage.protect_delete forbids DELETE; move the baseline files out of the way (the whole transaction is aborted anyway)
UPDATE storage.objects SET name = 'zzfix-baseline/' || id WHERE name LIKE '%' || (SELECT id FROM _ids WHERE k='a') || '/planted.jpg' OR name LIKE '%' || (SELECT id FROM _ids WHERE k='m') || '/voice_x_1.m4a';

\i 83_storage_chat_scope.sql

SELECT pg_temp.as_user('a'); SET LOCAL ROLE authenticated;
DO $$ BEGIN
  PERFORM pg_temp.ok(pg_temp.put('chat-attachments', pg_temp.uid('a') || '/1-photo.jpg') = 'ok', 'S1 upload into own chat-attachments folder works');
  PERFORM pg_temp.ok(pg_temp.put('chat-attachments', pg_temp.uid('a') || '/thumbnails/1-thumb_photo.jpg') = 'ok', 'S2 own thumbnail folder works');
  PERFORM pg_temp.ok(pg_temp.put('chat-attachments', pg_temp.uid('b') || '/planted.jpg') LIKE 'ERR:%', 'S3 upload into someone else''s folder refused');
  PERFORM pg_temp.ok(pg_temp.put('chat-attachments', 'loose.jpg') LIKE 'ERR:%', 'S4 upload outside any folder refused');
  PERFORM pg_temp.ok(pg_temp.put('chat-media', 'voice-messages/' || pg_temp.uid('m') || '/voice_' || pg_temp.uid('a') || '_1.m4a') = 'ok', 'S5 voice message into own match folder works (app path)');
  PERFORM pg_temp.ok(pg_temp.put('chat-media', 'voice-messages/' || pg_temp.uid('m') || '/voice_' || pg_temp.uid('b') || '_2.m4a') LIKE 'ERR:%', 'S6 voice file named as the other person refused');
  PERFORM pg_temp.ok(pg_temp.put('chat-media', 'voice-messages/' || pg_temp.uid('m2') || '/voice_' || pg_temp.uid('a') || '_3.m4a') LIKE 'ERR:%', 'S7 voice into a match you are not in refused');
  PERFORM pg_temp.ok(pg_temp.put('chat-media', pg_temp.uid('b') || '/t.png') LIKE 'ERR:%', 'S8 chat-media outside voice-messages refused');
END $$;
RESET ROLE; SELECT pg_temp.as_setup();
SELECT pg_temp.as_user('b'); SET LOCAL ROLE authenticated;
DO $$ BEGIN
  PERFORM pg_temp.ok(pg_temp.seen('chat-attachments', pg_temp.uid('a') || '/%') = 2, 'S9 the match partner can open A''s chat photos');
  PERFORM pg_temp.ok(pg_temp.seen('chat-media', 'voice-messages/' || pg_temp.uid('m') || '/%') = 1, 'S10 the match partner can play the voice message');
END $$;
RESET ROLE; SELECT pg_temp.as_setup();
SELECT pg_temp.as_user('c'); SET LOCAL ROLE authenticated;
DO $$ BEGIN
  PERFORM pg_temp.ok(pg_temp.seen('chat-attachments', pg_temp.uid('a') || '/%') = 0 AND pg_temp.seen('chat-media', 'voice-messages/' || pg_temp.uid('m') || '/%') = 0,
    'S11 a stranger sees none of it');
END $$;
RESET ROLE; SELECT pg_temp.as_setup();
SET LOCAL ROLE anon;
DO $$ BEGIN
  PERFORM pg_temp.ok(pg_temp.seen('chat-attachments', '%') = 0, 'S12 anonymous cannot list chat attachments');
END $$;
RESET ROLE;
DO $$ BEGIN
  PERFORM pg_temp.ok((SELECT NOT public FROM storage.buckets WHERE id = 'chat-attachments'), 'S13 chat-attachments bucket is private');
END $$;

\i 83_storage_chat_scope.rollback.sql
DO $$ BEGIN
  PERFORM pg_temp.ok((SELECT public FROM storage.buckets WHERE id = 'chat-attachments')
    AND EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND policyname = 'Public read for chat attachments')
    AND NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND policyname LIKE 'chat\_%')
    AND to_regprocedure('private.in_match_text(text)') IS NULL, 'R1 rollback restores the old policies and public bucket');
END $$;

DO $$ DECLARE f int; msg text; BEGIN
  SELECT count(*) FILTER (WHERE NOT ok) INTO f FROM _t;
  SELECT string_agg(CASE WHEN ok THEN 'PASS ' ELSE 'FAIL ' END || what, E'\n' ORDER BY n) INTO msg FROM _t;
  RAISE EXCEPTION '%', CASE WHEN f = 0 THEN 'FIX83_ALL_PASSED ' ELSE 'FIX83_FAILED ' || f || ' ' END || (SELECT count(*) FROM _t) || E' checks\n' || msg;
END $$;
