# Step 9: last-name privacy (A) and photos stage 1/2 (B), SignUpFlow fix (C)
Written Wed Dec 2 2026 (ET). Everything below is LOCAL on branch `role-separation-privacy` (worktree `/workspace/roommateswipe-privacy`, based on `role-separation@ce51866d`) plus DRAFT SQL. Nothing was applied, deployed or written to prod. Prod was only read (SELECTs, log queries) and the always-aborting tests were run.

## 1. Elon's answers and where each one is built
| # | Decision | Built as |
|---|---|---|
| A1 | Individual hosts/agents show "First L."; business listings show the business name | draft 21 (`compute_display_name` 5-arg, trigger fires on host_type/company_name, backfill 0 rows today); `utils/displayName.ts` + `supabase/functions/_shared/displayName.ts` (same rule, parity test); listings.host_name trigger in draft 22 |
| A2 | profile_slug = display name + random suffix; old links break | draft 22 (`make_profile_slug`, backup table `private.profile_slug_backup`, backfill of all slugs, client writes to profile_slug revoked) |
| A3 | Invites to people outside the app use "First L." | `send-group-invite`, `send-team-invite` use `displayNameOf`; no metadata full_name fallback |
| A4 | Native: revoke gated on a minimum app version | draft 26 (`app_min_versions`, `get_min_app_version`, seeded EMPTY = gate off), `hooks/useUpdateRequired`, `UpdateRequiredScreen`, `X-Client-Info` tag; plan in section 4 |
| A5 | No last names from the API for anyone, including inside groups/matches | draft 24 = migration C (revoke select on users.last_name, full_name); draft 25 (member name columns); 10 Edge Functions changed; admin names only through draft 23 RPC |

## 2. Draft inventory (all in /home/box/shared/roommateswipe/fixes/ and supabase/drafts/fixes/; each has `.rollback.sql` and `.test_always_aborts.sql`)
| Draft | What | Aborting test on prod (rolled back) | Safe to apply when |
|---|---|---|---|
| 21 display_name_business | company hosts show business name | 14/14 PASS | after web deploy |
| 22 slugs_and_host_names | new slugs (backup first), host_name trigger, revoke client slug writes | 19/19 PASS | after web deploy; breaks old profile links by design |
| 23 admin_user_names_rpc | staff-only audited RPC for names (max 200 ids) | 10/10 PASS | before C, after web deploy (admin screens call it) |
| 24 revoke_last_name_full_name_C | `revoke select (last_name, full_name)` | 23/23 PASS (runs 21 to 24, then the rollback) | **DO NOT APPLY** until all gates in section 4 are met |
| 25 member_name_columns | triggers force "First L." / business name into preformed_group_members.name and agent_group_invites.agent_name | 11/11 PASS | with 21 |
| 26 min_app_version | table + RPC, empty = no effect | 13/13 PASS | any time after 21 (no dependency), before the min row is set |
| 27 storage_stage1_chat_private | chat-attachments private + scoped policies; chat-media, report-evidence scoped | 34/34 PASS | **only after** the client deploy (section 5) |
| 28 storage_stage2_profile_photos_private | profile-photos private, signed-in read | 13/13 PASS | stage 2, not pre-approved (section 6) |
Order: 21, 22, 23, 25, 26 (all additive or invisible) then 27, later 28, finally 24 (C). Catalog check after all test runs: 0 leftover tables, functions, triggers, policies or fixture users; buckets unchanged (chat-attachments public=true, profile-photos public=true, chat-media and report-evidence private); `has_column_privilege(authenticated, users.last_name)` still true (C not applied). Row counts: 161 of 161 tables equal `applied/step8-final-all-counts.json` (saved as `applied/step9-after-21-28-tests-all-counts.json`).

## 3. Slug impact (read-only counts, Dec 2 2026 1:2x PM ET)
393 users; 324 have a profile_slug; 316 of them contain a hyphen, i.e. were built from first AND last name (the other 8 have no hyphen). `public_profile_enabled` is true for **0** users, so 0 public profile pages are live today. The only places that build a link from a slug are the testimonial share links in `TestimonialsScreen` and `ProfileScreen`; with 0 testimonials and 0 public profiles, the number of working shared links that break is 0 today (any link a user copied earlier stops resolving after draft 22). Slugs were client-writable (UPDATE grant) which is revoked in 22. The backup table lets Elon restore the old values with the draft 22 rollback.

## 4. Native rollout and migration C gates (Elon decision 4)
Facts: the revoke makes every request that names `users.last_name` or `users.full_name` fail with 42501 (including `select *`, filters, RETURNING). Last 24h of API logs show ~50 such requests to /rest/v1/users from current clients, so the old code is in use. A build that does not contain the gate cannot be stopped by it. Two ways exist to reach old builds: (a) **OTA**: `expo-updates` is installed and `runtimeVersion` policy is `appVersion` (1.0.0), so an `eas update` on channel production/preview reaches every existing 1.0.0 TestFlight build, no new binary needed; that is why the gate reads `app.json extra.clientVersion` (1.1.0 in this branch) and not the store version; (b) **expire** old TestFlight builds in App Store Connect so testers cannot keep running them.
Proposed dates (ET), all need Elon's go on the day:
- Thu Dec 3: after CTO-27 finishes its deploy, fast-forward `role-separation-privacy` into `role-separation`; web deploy; deploy the 10 Edge Functions (list in section 7). Apply drafts 21, 22, 23, 25, 26 (each followed by its aborting test and a 161-table count; no table may move except real sign-ups).
- Thu Dec 3 (same day, after the web deploy is live and old bundles purged): apply draft 27 (photos stage 1).
- Fri Dec 4: `eas update` (OTA) to production and preview with this branch's JS, plus a new TestFlight build (store version stays 1.0.0 or bump with a new runtime if native code changes). Remove or expire older TestFlight builds.
- Fri Dec 4 to Thu Dec 10: **watch window** (6 full days) using the plan below.
- Thu Dec 10: insert the minimum row (`ios` and `android` = `1.1.0`), which makes any build still on old JS show "Please update" only if it has the gate (new bundles do; old ones cannot).
- **Earliest C: Mon Dec 14**, only if every gate holds: (1) web deploy from section 4 is at least 7 days old and old web bundles are purged (hosting cache invalidated); (2) the watch query shows 0 name-column requests to `users` from untagged or version < 1.1.0 clients for 72 hours in a row, and the failing share (status >= 400) of all name requests is 0; (3) TestFlight: no build older than the OTA-updated one is installable; (4) admin screens, group invites and the 10 functions were smoke-tested after 23/25 (a staff user opens Users, Reports, Support; a renter and a host open profile, group, chat); (5) Elon confirms the exceptions in section 8; (6) Elon gives the explicit go for C on the day. If any gate fails, C waits: nothing breaks in the meantime.
Rollback of C is instant: `24_revoke_last_name_full_name_C.rollback.sql` (grant select back), no data change.

### API-log watch plan (read-only, no code needed; `query_logs`, 24h window per call)
```
select if(startsWith(log_attributes['request.headers.x_client_info'], 'rhome-app/'), splitByChar(' ', log_attributes['request.headers.x_client_info'])[1], 'untagged:' || substring(log_attributes['request.headers.x_client_info'], 1, 30)) as client,
       if(log_attributes['request.path'] = '/rest/v1/users', 'users', 'other') as tbl,
       countIf(positionCaseInsensitive(log_attributes['request.search'], 'last_name') > 0 or positionCaseInsensitive(log_attributes['request.search'], 'full_name') > 0) as name_requests,
       countIf((positionCaseInsensitive(log_attributes['request.search'], 'last_name') > 0 or positionCaseInsensitive(log_attributes['request.search'], 'full_name') > 0) and toInt32OrZero(log_attributes['response.status_code']) >= 400) as name_requests_failing,
       count() as all_requests
from logs where source = 'edge_logs' and startsWith(log_attributes['request.path'], '/rest/v1/')
group by client, tbl order by name_requests desc
```
Validated on the last 24h (works). Baseline today: every client is `untagged` (no `rhome-app/` tag yet) and ~50 name requests hit `users` (23 + 13 + 12 + 2). After the OTA, new clients appear as `rhome-app/<ios|android|web>/1.1.0`. Run it daily 9:00 ET from Dec 4. Also watch `/rest/v1/rpc/get_min_app_version` volume (how many apps start) and any 42501 on `users` after C (postgres_logs: `permission denied for table users`). Stop signals: name requests from `rhome-app/*/1.1.0` > 0 means a code path still names the column (fix before C).

## 5. Photos stage 1 (chat-attachments private + scoped storage; draft 27 + client)
Audit (read-only): prod has **0 messages and 0 group messages**, and 0 objects in chat-attachments, chat-media and report-evidence, so there is nothing to migrate; only 8 listing photos exist (stay public). Findings the draft closes: chat-attachments was a public bucket whose INSERT policy only checked the bucket (anyone signed in could write into any folder) and whose SELECT let even anonymous callers list every file; chat-media allowed any signed-in user to read/list all voice messages and upload anywhere; **report-evidence "Admins can view report evidence" had no admin check (role public): anyone, even anonymous, could list/read evidence** (the baseline test reproduces it). After 27: uploads only into `<uid>/...`; read only by the owner or someone sharing a match or group; voice only inside `voice-messages/<match_id>/` for match members; evidence only for staff or the uploader.
Client (done, tested): `services/signedMediaService` (batch `createSignedUrls`, 1h cache, accepts old public URLs and turns them into paths, falls back to the legacy URL if signing fails), `ChatImageMessage`, `ChatFileMessage`, `VoiceMessageBubble`, shared-media lists; new messages store `path`/`thumbnailPath` plus the old `url` fields so builds without the change still show them until the bucket flips; thumbnails now go to `<uid>/thumbnails/...`. Voice messages now sign from `filePath` (the stored 7-day URL used to expire).
Rollout order (hard): 1) web deploy + OTA/TestFlight with this client, old web bundles purged; 2) apply draft 27 and run its aborting test; 3) smoke: send a photo, a file and a voice message between two accounts, open shared media, report with evidence, then check as a stranger (blocked). Rollback: `27_..._private.rollback.sql` (restores every original policy and the public bucket). **This needs the web deploy**, and builds without the client change lose chat attachment rendering after step 2 (no data loss).
Not done on purpose: a MIME allow-list on chat-attachments (would reject unknown file types; follow-up if Elon wants it).

## 6. Photos stage 2 (profile/account photos private; local build + plan only)
Built: draft 28 (bucket private; any signed-in user can read unless the owner is restricted; owner write policies unchanged), `components/PrivateImage` (`PrivateImage` for expo-image, `PrivateRNImage` for react-native; signs only `profile-photos` URLs, passes everything else through, flag `PROFILE_PHOTOS_PRIVATE=false` in `lib/storageBuckets.ts` keeps the legacy first paint while the bucket is public), `scripts/codemod-private-image.mjs` (dry-run by default) which was applied in a SEPARATE commit (73 files, `git revert` it if stage 2 is dropped), tests in tests/privateImage.test.tsx and tests/signedMedia.test.ts. No data migration: stored values stay public-form URLs and the bucket holds 0 objects.
Rollout: web deploy + OTA with the codemod commit; wait one OTA cycle; then one more web deploy flipping `PROFILE_PHOTOS_PRIVATE` to true (optional, saves a dead request per avatar), then draft 28; smoke every avatar surface (swipe deck, chat list, group cards, host dashboard). Listing photos stay public. Needs Elon's go (not pre-approved).

## 7. Edge Functions changed (deploy after the web deploy, before C)
`pi-auto-notify`, `pi-auto-expire`, `pi-host-matchmaker`, `pi-auto-assemble`, `send-group-invite`, `send-team-invite`, `send-push-notification`, `generate-group-suggestions`, `company-pair-group`, `agent-pair-group`, plus new `_shared/displayName.ts`. Side fixes found on the way: `pi-auto-notify` and `pi-auto-expire` selected a column `users.name` that does not exist; `pi-auto-assemble` read photos from `users.photos` (does not exist, so its photo check always saw nobody; now `profiles.photos`, which may change who is auto-assembled: expect MORE candidates qualify). Mirrors of the changed functions are in `supabase/drafts/fixes/functions/`.

## 8. Exceptions Elon must confirm (against "no last names for anyone")
1. **Staff**: admins/support still see full names through audited RPCs (`admin_search_users`, `admin_list_reports`, `admin_user_names`); the alternative is staff see "First L." too (then moderation cannot tell two people with the same first name and initial apart).
2. `team_members.full_name`: a name the company owner types for an invitee; visible to that company only; 0 rows.
3. Staff-only tables with names (`license_review_queue.legal_name`, `affiliate_payout_voids.voided_by_name`); users' own rows (own last name via `get_my_user()`).
4. Legacy `web/admin.html` is already broken (queries denied columns) and is not fixed.
5. Users typing a last name in a group or chat message body: text is user content, out of scope.

## 9. SignUpFlow fix (C)
Bug: sign-up ran `users.update({avatar_url, photos})` and `users.update({city, state, neighborhood, borough, lat, lng, ...})`; `users` has no `photos`, `borough`, `lat`, `lng`, so PostgREST rejected both updates whole and the error was swallowed: neither the sign-up photo nor the chosen city/state/neighborhood was ever saved. Now `services/signupPhotoService.ts`: photo to `users.avatar_url` and, for renters, `profiles.photos`; city/state/neighborhood/search intent to `users`; lat/lng to `profiles.coordinates {lat,lng}` (renters); `borough` dropped (no column anywhere). 9 tests. Renters without a profiles row get one created (206 of 348 renters have one today).

## 10. Approvals and dates needed from Elon
1. Go to merge `role-separation-privacy` after CTO-27 and web-deploy (proposed Thu Dec 3).
2. Go to apply 21, 22, 23, 25, 26 (additive) after that deploy; separate go for 27 (pre-approved in principle, needs the deploy first).
3. Go to run `eas update` (OTA) + TestFlight build and to expire old TestFlight builds (proposed Fri Dec 4).
4. Date for the minimum-version row (proposed Thu Dec 10) and for C (earliest Mon Dec 14, gates in section 4). C itself needs a fresh explicit go.
5. Decision on the staff exception (section 8.1) and stage 2 (draft 28) go.
