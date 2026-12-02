# Public photo buckets: options and tradeoffs. WRITE-UP ONLY, nothing changed (Dec 2 2026, ET)

## 1. What exists today (read-only, prod)
| Bucket | public | objects | notes |
|---|---|---|---|
| `profile-photos` | yes | 0 | owner-only write/select/update/delete by first folder = `auth.uid()` (draft 01, applied). Public URL works for anyone on the internet, no login. 10 MB, image types only. |
| `listing-photos` | yes | 8 (310 KB) | public read policy; write/delete by first folder = `auth.uid()`; 15 MB limit, no MIME limit. 1 listing uses them. |
| `chat-attachments` | yes | 0 | public read; INSERT allowed to ANY authenticated user with NO path check (policy only checks the bucket); delete is folder-scoped. Client uploads to `<userId>/...` and `thumbnails/<userId>/...`, so the thumbnail delete policy (folder 1 = uid) does not match the thumbnail path. |
| `chat-media` | no | 0 | voice messages. Read policy: any authenticated user (no membership check). Client stores a signed URL valid 7 days IN the message row, so old voice messages stop working after 7 days. |
| `avatars`, `profile-images`, `listing-images`, `documents`, `data-exports`, `license-documents`, `report-evidence` | no | 0 | private. `license-documents` and `data-exports` are correctly owner-scoped. |
Database side: `users.avatar_url` has 115 values, ALL external (Google/Apple profile image URLs), 0 point at our storage. `profiles.photos` has 52 rows with photos, 0 in our storage. 1 listing has photos in `listing-photos`. So today almost nothing depends on our public buckets: migrating now is nearly free, and gets harder with every user upload.
Also noticed (not fixed): `screens/auth/SignUpFlow.tsx` updates `users` with a `photos` column, but `users` has no `photos` column in prod, so that update likely fails as a whole and `avatar_url` is never saved after sign-up upload. Needs a check (not verified end to end).

## 2. What "public" means here
- Anyone with the URL can fetch the photo without logging in, forever, including after the owner deletes the account if the file is not removed (the purge draft 10 removes files; it is not scheduled) and from CDN/browser caches.
- Visibility rules in the database (blocked users, restricted/under-18 accounts, deleted accounts, private chats) do not apply to the file. A paused under-18's photo stays fetchable by URL.
- Listing is not possible without a SELECT policy (there is none for the public role on `profile-photos`), and names are `<userId>/<timestamp>_<name>`, so guessing is hard; the risk is leaked or shared URLs, not scraping by listing.

## 3. Options
**A. Keep public, harden around it** (cheapest)
- Random file names (uuid), scope every INSERT policy by folder, make `chat-attachments` private (0 objects, no migration), add MIME limits, run the purge on delete, set `cache-control`.
- Pros: no client change for profile photos, full CDN caching, zero added latency. Cons: URL = permanent bearer link; no per-viewer rules; restricted/blocked users' photos still fetchable by URL.
**B. Private bucket + signed URLs (recommended for profile and chat photos)**
- Bucket private. A SELECT policy on `storage.objects` decides who may sign: for `profile-photos`, `authenticated` and the owner is not restricted (`private.is_restricted(folder uid)`), not deleted, not blocking the viewer; for chat media, folder = `match_id` with a membership check.
- Client calls `createSignedUrls(paths, expiresIn)` (one batched request per screen), stores PATHS (not URLs) in the database, and a helper `resolvePhoto()` turns a path into a URL (and passes external `https://` avatar URLs through unchanged).
- Pros: enforces restricted/blocked/deleted rules at the file level, URLs expire (leaks are time-boxed), fixes the 7-day voice message problem when paths are stored. Cons: one extra request per list/screen; signed URLs differ per call, so browser/CDN caches miss unless the expiry is rounded to a fixed window (e.g. the next hour) so the same URL is reused within the window (whether Supabase signing is deterministic for the same path and expiry is UNVERIFIED, test it); every place that renders a photo must go through the helper (roughly the deck, profile, chat, groups, host and company screens: grep `avatar_url|photos|cover_photo_url`).
**C. Private bucket + authenticated fetch** (no signed URLs): RN `Image` can send headers, web `<img>` cannot. Web would need blob URLs from `fetch` with the user's JWT (more code, no browser caching across tabs). Not recommended for web.
**D. Image proxy** (Edge Function or Cloudflare Worker): checks the JWT and rules, streams the file, edge-caches per user class. Most control and best caching, most code and a new moving part (and Edge Function invocation cost per image unless cached). Consider later if B's latency or cache misses hurt.
**E. Copy third-party avatars** (Google/Apple) into our bucket: 115 users currently hotlink another company's server, which leaks viewer IP/referrer to that company and can break when their URL expires. Optional; separate decision.

## 4. Path scoping to fix regardless of option (tiny migration, 0 objects so no data move)
- `chat-attachments`: INSERT only into `<auth.uid()>/...` and `thumbnails/<auth.uid()>/...` (policy uses two checks), and delete the same two. Or make the bucket private and use B.
- `chat-media`: change the SELECT policy from "any authenticated user" to membership of the match in the first folder; upload path `<match_id>/<uuid>.m4a`; client stores the path.
- `listing-photos`: keep public (listings are public by design: `listings.address` is selectable by anon for active listings), add an image-only MIME list. Photos of a rented or hidden listing stay reachable by URL; acceptable or move to B.
- All buckets: a MIME allowlist and size limit (only 2 of 11 have a MIME allowlist).

## 5. Migration of existing URLs
- Profile/avatar: nothing to move (0 in storage). The 115 external avatar URLs stay as they are (the helper passes `https://` through).
- Listing: 1 listing, 8 files. Leave public (recommended), or move files and store paths.
- New rule from the day of the switch: columns hold storage PATHS; reading code uses `resolvePhoto()`, which also understands old `/storage/v1/object/public/<bucket>/...` URLs (strip prefix and sign), so a mixed database keeps rendering. Do the code first (reads both forms), then flip uploads to store paths, then flip the bucket to private, then backfill any remaining full URLs into paths.
- Rollback: set the bucket back to `public = true`; old URLs work again, nothing is deleted.
- Old cached web bundles that render stored public URLs will show broken images after the bucket flips: same cache-lifetime wait as in the last-name plan.

## 6. Cost and performance (estimates; not measured)
- Storage today is 310 KB. Supabase egress/storage quotas depend on the plan (not checked here). Signed URLs do not change bytes served, they reduce CDN cache hits, which can raise origin egress and latency for hot images. Mitigate with the rounded-expiry trick or option D.
- Signing: one HTTP call per batch (a deck page of ~20 cards with 1 to 3 photos fits in one `createSignedUrls`). Expect tens of ms extra per screen; measure on staging before deciding. Cache signed results in memory for most of their lifetime.
- Policy cost: the SELECT policy runs per signing call, not per image byte; a `private.is_restricted` primary-key lookup is negligible.

## 7. Recommendation
1. Now (no data, no client change): fix path scoping, make `chat-attachments` private, scope `chat-media` by match, add MIME limits. Draft + rollback + always-aborting test if approved.
2. Before launch growth: B for `profile-photos` and chat media, with `resolvePhoto()` shipped first. Keep `listing-photos` public.
3. Revisit D only if signed-URL latency or cache misses show up in measurements.
## 8. Decisions for Elon
(a) Is "profile photo fetchable by URL without login" acceptable at launch, given paused/under-18 and blocked-user rules? (b) B now or A first? (c) Keep listing photos public? (d) Copy third-party avatars into our storage?
