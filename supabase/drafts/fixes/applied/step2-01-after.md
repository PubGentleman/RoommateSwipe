# Step 2 / draft 01 AFTER: APPLIED as migration `step2_01_storage_profile_photos`
- `profile-photos`: public=true, 10 MB, image mimes only. `license-documents`: public=false, 10 MB, images+pdf.
- 8 policies, all `authenticated` only (owner folder = auth.uid()): profile_photos_owner_{insert,select,update,delete}, license_docs_owner_{insert,select,update,delete}.
- Policies naming the new buckets that apply to public/anon: 0 (so no public listing of either bucket; public bucket serves object URLs only).
- storage.objects still 8 rows (nothing written). Counts 395/393/241/393 unchanged.
- Unverified: an actual upload by a real signed-in user (needs the web build with Fix 01 and a login); the owner-folder policy is verified from the catalog, not by a live upload.
