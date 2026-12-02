update storage.buckets set public = true where id = 'profile-photos';
drop policy if exists "profile_photos_signed_in_select" on storage.objects;
