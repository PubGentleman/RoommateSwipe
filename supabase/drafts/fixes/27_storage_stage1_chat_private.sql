-- 27_storage_stage1_chat_private.sql
-- STATUS: DRAFT v1. NOT APPLIED. Written Dec 2 2026 (ET). PHOTOS STAGE 1. Pre-approved by Elon to apply later "on the same conditions as drafts 15-20" -- but ONLY AFTER the client deploy (see ORDER).
-- ORDER (hard): 1) web deploy + TestFlight build with services/signedMediaService (renders old public URLs AND new stored paths through signed URLs, uploads into <uid>/...),
--               2) old web bundles purged, 3) THIS draft. If this runs first, chat photos/files in builds without the client change stop rendering (no data is lost; the URL form dies).
-- WHAT IT FIXES (audited read-only Dec 2 2026; every bucket below currently holds 0 objects except listing-photos (8, stays public) and prod has 0 messages, so no data moves):
--   chat-attachments  PUBLIC bucket. INSERT policy only checks the bucket (anyone signed in can write into ANY user's folder or anywhere); SELECT policy "Public read" lets even anonymous
--                     callers read AND LIST every file. -> bucket private (+10 MB limit, what the client already enforces); INSERT only into your own folder <uid>/...;
--                     SELECT (=create a signed URL) only for the owner or someone who shares a match or a group with the owner.
--   chat-media        private bucket, but INSERT only checks "signed in" (any path) and SELECT lets every signed-in user read/list every voice message. -> INSERT only to
--                     voice-messages/<match_id>/... for a match you are in; SELECT only for a participant of that match.
--   report-evidence   private bucket, but "Admins can view report evidence" has NO admin check (roles=public, using bucket_id only): anyone, even anonymous, could read/list evidence.
--                     -> SELECT only for staff (admin_users) or the uploader's own folder; INSERT unchanged in meaning (own folder) but limited to signed-in users.
-- NOT TOUCHED: listing-photos (public by decision, writes already scoped), profile-photos (stage 2: draft 28), license-documents (owner-scoped already).
-- BEHAVIOUR NOTE: the read scope for chat files is "anyone who shares a chat with the uploader" (match or group), not "anyone who can see the specific message"; enough for chat, no per-message lookup cost.
-- RISKS: MEDIUM until the client is deployed (see ORDER), LOW after. Rollback restores every original policy and the public bucket: 27_storage_stage1_chat_private.rollback.sql.

-- ---------- helpers (private schema; authenticated has USAGE there already) ----------
create or replace function private.chat_folder_uuid(p_name text)
returns uuid
language sql
immutable
set search_path to ''
as $function$
  select case when (storage.foldername(p_name))[1] ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
              then ((storage.foldername(p_name))[1])::uuid end;
$function$;

create or replace function private.shares_chat_with(p_other uuid)
returns boolean
language sql
stable
security definer
set search_path to ''
as $function$
  select p_other is not null and auth.uid() is not null and (
    p_other = auth.uid()
    or exists (select 1 from public.matches m
                where (m.user_id_1 = auth.uid() and m.user_id_2 = p_other)
                   or (m.user_id_2 = auth.uid() and m.user_id_1 = p_other))
    or exists (select 1 from public.group_members a join public.group_members b on b.group_id = a.group_id
                where a.user_id = auth.uid() and b.user_id = p_other)
  );
$function$;

create or replace function private.in_match_text(p_match text)
returns boolean
language sql
stable
security definer
set search_path to ''
as $function$
  select auth.uid() is not null
     and p_match ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
     and exists (select 1 from public.matches m
                  where m.id = p_match::uuid and (m.user_id_1 = auth.uid() or m.user_id_2 = auth.uid()));
$function$;
revoke all on function private.chat_folder_uuid(text), private.shares_chat_with(uuid), private.in_match_text(text) from public, anon;
grant execute on function private.chat_folder_uuid(text), private.shares_chat_with(uuid), private.in_match_text(text) to authenticated;

-- ---------- chat-attachments ----------
drop policy if exists "Authenticated users can upload chat attachments" on storage.objects;
drop policy if exists "Public read for chat attachments" on storage.objects;
create policy "chat_attachments_owner_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'chat-attachments' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "chat_attachments_chat_select" on storage.objects for select to authenticated
  using (bucket_id = 'chat-attachments' and private.shares_chat_with(private.chat_folder_uuid(name)));
-- "Users can delete own chat attachments" (owner folder) stays as it is.
update storage.buckets set public = false, file_size_limit = 10485760 where id = 'chat-attachments';

-- ---------- chat-media (voice messages) ----------
drop policy if exists "Users can upload chat media" on storage.objects;
drop policy if exists "Authenticated users can view chat media" on storage.objects;
create policy "chat_media_match_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'chat-media' and (storage.foldername(name))[1] = 'voice-messages' and private.in_match_text((storage.foldername(name))[2]));
create policy "chat_media_match_select" on storage.objects for select to authenticated
  using (bucket_id = 'chat-media' and (storage.foldername(name))[1] = 'voice-messages' and private.in_match_text((storage.foldername(name))[2]));

-- ---------- report-evidence ----------
drop policy if exists "Admins can view report evidence" on storage.objects;
drop policy if exists "Users can upload report evidence" on storage.objects;
create policy "report_evidence_owner_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'report-evidence' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "report_evidence_staff_or_owner_select" on storage.objects for select to authenticated
  using (bucket_id = 'report-evidence' and (private.is_staff((select auth.uid())) or (storage.foldername(name))[1] = (select auth.uid())::text));
