-- 28_storage_stage2_profile_photos_private.sql
-- STATUS: DRAFT v1. NOT APPLIED. PHOTOS STAGE 2 (plan + local build only; NOT pre-approved to apply: needs Elon's go after stage 1 has been live and the client below is deployed). Written Dec 2 2026 (ET).
-- NEEDS: draft 27 first (uses private.chat_folder_uuid).
-- WHAT: profile and account photos (bucket profile-photos, folder <uid>/) stop being world-readable.
--   - bucket becomes private: the https://.../object/public/profile-photos/... links stop working for everyone, including anonymous visitors and search engines.
--   - any SIGNED-IN user can read (= get a signed URL for) a photo, unless its owner is a restricted/paused account (restricted accounts are already hidden from others by draft 17).
--     Per-viewer rules ("only people you matched with") are NOT used: the swipe deck must show strangers' photos by design.
--   - owners keep their existing owner-only INSERT/UPDATE/DELETE/SELECT policies (drafts 01).
-- DEPENDS ON THE CLIENT (components/PrivateImage + services/signedMediaService with the 'profile-photos' bucket) being deployed to web AND in TestFlight builds. The stored values (users.avatar_url, profiles.photos)
--   stay the same public-form URLs; the client turns them into signed URLs at render time, so there is no data migration (the bucket has 0 objects today anyway).
-- NOT COVERED: emails or pushes that embed a profile photo link (none found: no Edge Function puts avatar/photos into an email, checked Dec 2), web/roommate-profile.html (no photos), listing photos (stay public by decision).
-- RISKS: HIGH if applied before the client is everywhere (every avatar renders blank in old builds). Rollback: 28_..._private.rollback.sql (policy dropped, bucket public again).

drop policy if exists "profile_photos_signed_in_select" on storage.objects;
create policy "profile_photos_signed_in_select" on storage.objects for select to authenticated
  using (bucket_id = 'profile-photos'
         and (private.chat_folder_uuid(name) = (select auth.uid())
              or not private.is_restricted(private.chat_folder_uuid(name))));
update storage.buckets set public = false where id = 'profile-photos';
