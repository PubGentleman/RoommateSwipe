drop policy if exists "report_evidence_staff_or_owner_select" on storage.objects;
drop policy if exists "report_evidence_owner_insert" on storage.objects;
create policy "Admins can view report evidence" on storage.objects for select to public using (bucket_id = 'report-evidence');
create policy "Users can upload report evidence" on storage.objects for insert to public
  with check (bucket_id = 'report-evidence' and (storage.foldername(name))[1] = (auth.uid())::text);

drop policy if exists "chat_media_match_select" on storage.objects;
drop policy if exists "chat_media_match_insert" on storage.objects;
create policy "Authenticated users can view chat media" on storage.objects for select to public
  using (bucket_id = 'chat-media' and auth.role() = 'authenticated');
create policy "Users can upload chat media" on storage.objects for insert to public
  with check (bucket_id = 'chat-media' and auth.role() = 'authenticated');

update storage.buckets set public = true, file_size_limit = null where id = 'chat-attachments';
drop policy if exists "chat_attachments_chat_select" on storage.objects;
drop policy if exists "chat_attachments_owner_insert" on storage.objects;
create policy "Public read for chat attachments" on storage.objects for select to public using (bucket_id = 'chat-attachments');
create policy "Authenticated users can upload chat attachments" on storage.objects for insert to authenticated
  with check (bucket_id = 'chat-attachments');

drop function if exists private.in_match_text(text);
drop function if exists private.shares_chat_with(uuid);
drop function if exists private.chat_folder_uuid(text);
