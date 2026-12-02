-- ROLLBACK for 01_storage_profile_photos.sql (DRAFT, not applied).
drop policy if exists "profile_photos_owner_insert" on storage.objects;
drop policy if exists "profile_photos_owner_select" on storage.objects;
drop policy if exists "profile_photos_owner_update" on storage.objects;
drop policy if exists "profile_photos_owner_delete" on storage.objects;
drop policy if exists "license_docs_owner_insert" on storage.objects;
drop policy if exists "license_docs_owner_select" on storage.objects;
drop policy if exists "license_docs_owner_update" on storage.objects;
drop policy if exists "license_docs_owner_delete" on storage.objects;
-- Buckets: Supabase blocks direct DELETE on storage tables. To remove them, empty and delete them in the
-- dashboard (Storage) or via the Storage API. Making them private neutralises them meanwhile:
update storage.buckets set public = false where id in ('profile-photos', 'license-documents');
