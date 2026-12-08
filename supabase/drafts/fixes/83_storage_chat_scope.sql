-- Draft 83: chat storage scoped to the signed-in user (fix list Dec 7 2026, item 5). Replaces the chat parts of draft 27
-- (draft 27 as a whole no longer applies cleanly: its report-evidence half was applied in step 14, so its test stops at 42710).
-- Finding: feature-verification-1202.md E1.18 (a user can write into another user's chat-media folder) + the draft 27 audit.
--   chat-attachments (PUBLIC bucket today; INSERT checks only the bucket; anonymous can read and list everything)
--     -> bucket private, 10 MB limit (what the app enforces); INSERT only into <auth.uid()>/...; read (signed URL) only for the
--        uploader or someone who shares a match or a group with the uploader. The owner-folder DELETE policy stays.
--   chat-media (voice; INSERT and SELECT only check "signed in")
--     -> INSERT only to voice-messages/<match you are in>/voice_<auth.uid()>_<...>; SELECT only for a participant of that match.
-- App: this web build (and d2362562) already uploads to these paths and shows chat files through signed URLs
-- (services/signedMediaService.ts, chatAttachmentService.ts, messageService.ts sendVoiceMessage). Production holds 0 chat-attachments
-- objects and 2 test objects in chat-media (not under voice-messages/; they stay, only staff/service can see them afterwards).
-- ORDER: after the web build from this branch is live (older native builds that read public chat-attachment URLs would stop showing them).
BEGIN;

CREATE OR REPLACE FUNCTION private.chat_folder_uuid(p_name text)
RETURNS uuid LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE WHEN (storage.foldername(p_name))[1] ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
              THEN ((storage.foldername(p_name))[1])::uuid END;
$$;

CREATE OR REPLACE FUNCTION private.shares_chat_with(p_other uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT p_other IS NOT NULL AND auth.uid() IS NOT NULL AND (
    p_other = auth.uid()
    OR EXISTS (SELECT 1 FROM public.matches m
                WHERE (m.user_id_1 = auth.uid() AND m.user_id_2 = p_other)
                   OR (m.user_id_2 = auth.uid() AND m.user_id_1 = p_other))
    OR EXISTS (SELECT 1 FROM public.group_members a JOIN public.group_members b ON b.group_id = a.group_id
                WHERE a.user_id = auth.uid() AND b.user_id = p_other)
  );
$$;

CREATE OR REPLACE FUNCTION private.in_match_text(p_match text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT auth.uid() IS NOT NULL
     AND p_match ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
     AND EXISTS (SELECT 1 FROM public.matches m
                  WHERE m.id = p_match::uuid AND (m.user_id_1 = auth.uid() OR m.user_id_2 = auth.uid()));
$$;
REVOKE ALL ON FUNCTION private.chat_folder_uuid(text), private.shares_chat_with(uuid), private.in_match_text(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.chat_folder_uuid(text), private.shares_chat_with(uuid), private.in_match_text(text) TO authenticated;

-- chat-attachments
DROP POLICY IF EXISTS "Authenticated users can upload chat attachments" ON storage.objects;
DROP POLICY IF EXISTS "Public read for chat attachments" ON storage.objects;
DROP POLICY IF EXISTS "chat_attachments_owner_insert" ON storage.objects;
DROP POLICY IF EXISTS "chat_attachments_chat_select" ON storage.objects;
CREATE POLICY "chat_attachments_owner_insert" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'chat-attachments' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text);
CREATE POLICY "chat_attachments_chat_select" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'chat-attachments' AND private.shares_chat_with(private.chat_folder_uuid(name)));
UPDATE storage.buckets SET public = false, file_size_limit = 10485760 WHERE id = 'chat-attachments';

-- chat-media (voice messages)
DROP POLICY IF EXISTS "Users can upload chat media" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users can view chat media" ON storage.objects;
DROP POLICY IF EXISTS "chat_media_match_insert" ON storage.objects;
DROP POLICY IF EXISTS "chat_media_match_select" ON storage.objects;
CREATE POLICY "chat_media_match_insert" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'chat-media'
              AND (storage.foldername(name))[1] = 'voice-messages'
              AND private.in_match_text((storage.foldername(name))[2])
              AND storage.filename(name) LIKE 'voice\_' || (SELECT auth.uid())::text || '\_%');
CREATE POLICY "chat_media_match_select" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'chat-media' AND (storage.foldername(name))[1] = 'voice-messages' AND private.in_match_text((storage.foldername(name))[2]));

COMMIT;
