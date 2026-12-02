-- DRAFT 01 - NOT APPLIED. Fixes: profile photo upload (bucket `profile-photos` missing), sign-up avatar upload
-- (private `avatars` bucket with no policy), agent license upload (bucket `license-documents` missing).
-- Additive + idempotent. Rollback: 01_storage_profile_photos.rollback.sql
-- Verified against live schema (read-only, Dec 2 2026): buckets live = avatars, chat-attachments, chat-media,
-- data-exports, documents, listing-images, listing-photos, profile-images, report-evidence. No policy on `avatars`.
-- Client: lib/storageBuckets.ts + services/profileService.ts + screens/auth/SignUpFlow.tsx upload to these names.

-- 1) Public-read bucket for profile photos. Public bucket = object URLs work for everyone (deck, profile cards)
--    WITHOUT a SELECT policy, so nobody can LIST other users' folders through the API.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('profile-photos', 'profile-photos', true, 10485760,
        array['image/jpeg','image/png','image/webp','image/heic','image/heif'])
on conflict (id) do update
  set public = true,
      file_size_limit = 10485760,
      allowed_mime_types = array['image/jpeg','image/png','image/webp','image/heic','image/heif'];

-- 2) Owner-only write (first folder = auth.uid()). SELECT/UPDATE for the owner are required for upload({upsert:true}).
drop policy if exists "profile_photos_owner_insert" on storage.objects;
create policy "profile_photos_owner_insert" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'profile-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "profile_photos_owner_select" on storage.objects;
create policy "profile_photos_owner_select" on storage.objects
  for select to authenticated
  using (bucket_id = 'profile-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "profile_photos_owner_update" on storage.objects;
create policy "profile_photos_owner_update" on storage.objects
  for update to authenticated
  using (bucket_id = 'profile-photos' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'profile-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "profile_photos_owner_delete" on storage.objects;
create policy "profile_photos_owner_delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'profile-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- 3) Private bucket for agent/company license documents (client: SignUpFlow, HostAgentSetupScreen,
--    WebAgentOnboardingScreen). Owner-only; reviewers read through the service role (admin-license-review).
--    Before this fix an agent license was written to the PUBLIC profile-photos path by the web onboarding screen.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('license-documents', 'license-documents', false, 10485760,
        array['image/jpeg','image/png','image/webp','image/heic','image/heif','application/pdf'])
on conflict (id) do update
  set public = false,
      file_size_limit = 10485760,
      allowed_mime_types = array['image/jpeg','image/png','image/webp','image/heic','image/heif','application/pdf'];

drop policy if exists "license_docs_owner_insert" on storage.objects;
create policy "license_docs_owner_insert" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'license-documents' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "license_docs_owner_select" on storage.objects;
create policy "license_docs_owner_select" on storage.objects
  for select to authenticated
  using (bucket_id = 'license-documents' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "license_docs_owner_update" on storage.objects;
create policy "license_docs_owner_update" on storage.objects
  for update to authenticated
  using (bucket_id = 'license-documents' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'license-documents' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "license_docs_owner_delete" on storage.objects;
create policy "license_docs_owner_delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'license-documents' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- The legacy private `avatars` bucket is left untouched (no policy = no access). The client no longer uses it.
