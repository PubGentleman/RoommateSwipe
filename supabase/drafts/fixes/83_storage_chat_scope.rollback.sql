-- Rollback for draft 83: restores the exact policies and public bucket of Dec 7 2026.
BEGIN;
DROP POLICY IF EXISTS "chat_media_match_select" ON storage.objects;
DROP POLICY IF EXISTS "chat_media_match_insert" ON storage.objects;
CREATE POLICY "Authenticated users can view chat media" ON storage.objects FOR SELECT TO public
  USING (bucket_id = 'chat-media' AND auth.role() = 'authenticated');
CREATE POLICY "Users can upload chat media" ON storage.objects FOR INSERT TO public
  WITH CHECK (bucket_id = 'chat-media' AND auth.role() = 'authenticated');
UPDATE storage.buckets SET public = true, file_size_limit = NULL WHERE id = 'chat-attachments';
DROP POLICY IF EXISTS "chat_attachments_chat_select" ON storage.objects;
DROP POLICY IF EXISTS "chat_attachments_owner_insert" ON storage.objects;
CREATE POLICY "Public read for chat attachments" ON storage.objects FOR SELECT TO public USING (bucket_id = 'chat-attachments');
CREATE POLICY "Authenticated users can upload chat attachments" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'chat-attachments');
DROP FUNCTION IF EXISTS private.in_match_text(text);
DROP FUNCTION IF EXISTS private.shares_chat_with(uuid);
DROP FUNCTION IF EXISTS private.chat_folder_uuid(text);
COMMIT;
