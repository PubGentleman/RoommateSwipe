# Step 2 / draft 01 BEFORE (storage buckets + policies), Wed Dec 2, 2026 ET. Authorized pt263u.
Live before (read-only):
- buckets: avatars(private), listing-images(private), documents(private), profile-images(private), chat-attachments(PUBLIC), report-evidence(private), chat-media(private), data-exports(private), listing-photos(PUBLIC, 15 MB). **No `profile-photos`, no `license-documents`.**
- storage.objects: only 8 objects (all listing-photos). No policy names starting `profile_photos_` or `license_docs_`. No policy touches avatars/profile-images/documents.
- counts auth.users 395 / users 393 / profiles 241 / subscriptions 393.
Draft fits live state (new bucket ids, new policy names, `on conflict` upsert, drop-if-exists).
Design check: profile-photos = public bucket (object URLs readable by anyone, NO anon/public SELECT policy so no listing through the API; authenticated can only select/write/update/delete their own `<uid>/...` folder). license-documents = private, owner-only policies, no public policy.
## Exact rollback
```sql
drop policy if exists "profile_photos_owner_insert" on storage.objects;
drop policy if exists "profile_photos_owner_select" on storage.objects;
drop policy if exists "profile_photos_owner_update" on storage.objects;
drop policy if exists "profile_photos_owner_delete" on storage.objects;
drop policy if exists "license_docs_owner_insert" on storage.objects;
drop policy if exists "license_docs_owner_select" on storage.objects;
drop policy if exists "license_docs_owner_update" on storage.objects;
drop policy if exists "license_docs_owner_delete" on storage.objects;
update storage.buckets set public = false where id in ('profile-photos', 'license-documents');
-- (buckets did not exist before; removing them needs the dashboard/Storage API once they are empty)
```
