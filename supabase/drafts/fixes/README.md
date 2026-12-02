# Rhome fix drafts: what they are, how risky, in what order

Written Wed Dec 2, 2026 (America/New_York). Code is on branch `fix-features` in `/workspace/roommateswipe-fixes` (last commit 2f42f641).
**Nothing in this folder has been applied or deployed.** Every SQL file was written against the live schema read through the Supabase connector (read only) and has a matching `.rollback.sql`. All SQL is additive/idempotent. No secret is written in any file.

## SQL migrations: apply in this order (SQL editor, one file at a time)

| # | File | Fixes | Risk | Notes |
|---|---|---|---|---|
| 1 | `12_linter_fixes.sql` block 1 (do this FIRST, even alone) | `conversations` view is SECURITY DEFINER and anon has SELECT: signed-out people can read every matched pair's last message | LOW (smoke-test the Messages list after) | Run only block 1 early if the rest waits. The whole file is applied last in the normal order below |
| 2 | `01_storage_profile_photos.sql` | profile photo upload, sign-up avatar, agent license upload (buckets/policies) | LOW | Needs web build with Fix 01 to use the new bucket names |
| 3 | `02_chat_rls_membership.sql` | anyone could write into any chat; message edit/read guards; group message update | MEDIUM (changes who can write chat) | Test: send a message in a real match, mark read, edit a group message |
| 4 | `03_listings_select_policy.sql` | listings readable by anyone (inactive/hidden too) | MEDIUM (browse must still show active listings) | Test signed-out /explore and a host's own paused listing |
| 5 | `04_missing_rpcs_votes_daily_actions.sql` | `consume_daily_action`, `increment_vote_count`, `record_listing_view`, `profiles.commute_address` | LOW | |
| 6 | `05_team_agent_schema_alignment.sql` | team_members.full_name, agent invite columns, notify trigger | LOW | |
| 7 | `06_matches_accept_path.sql` | mutual match creation (trigger), cold/support matches, duplicate pairs | MEDIUM | Changes `check_mutual_match` and matches policies. Apply BEFORE the web build with Fix 05 goes live |
| 8 | `07_signup_name_birthday.sql` | sign-up name + date of birth saved; under-18 rejected server-side | MEDIUM (touches the auth.users trigger; sign-up must be tested right after) | If sign-up breaks, run the rollback immediately |
| 9 | `08_admin_reports_queue.sql` | admin Reports tab RPCs | LOW | |
| 10 | `09_group_join_and_host_rpcs.sql` | group join approve/decline, host reassign | LOW | |
| 11 | `10_purge_deleted_accounts.sql` | helper functions for the 30-day delete purge | LOW (nothing runs it yet) | Counsel decides retention first |
| 12 | `11_cron_jobs.sql` | scheduled jobs + mutual-match push trigger | MEDIUM (starts sending real pushes) | First: Errol adds Vault secret `service_role_key`. Deploy functions first. Purge job stays commented |
| 13 | `12_linter_fixes.sql` | search_path, anon EXECUTE on SECURITY DEFINER functions, deny-all policies on closed tables | LOW-MEDIUM | Apply after 06, 07, 11 (it revokes trigger-function grants) |


## APPLIED to production so far (details in `applied/`)
| When (ET, Dec 2 2026) | Migration | Source |
|---|---|---|
| Step 1 | step1_conversations_view_security | block 1 of 12 |
| Step 2 | step2_01_storage_profile_photos | 01 |
| Step 2 | step2_04_missing_rpcs_votes_daily_actions | 04 |
| Step 2 | step2_05_team_agent_schema_alignment | 05 |
| Step 2 | step2_08_admin_reports_queue | 08 |
| Step 2 | step2_09_group_join_and_host_rpcs | 09 |
| Step 2 | step2_12b_linter_fixes_remaining | blocks 2-4 of 12 (`12b_linter_fixes_remaining.sql`) |
| Step 3 | step3_03b_listings_visibility_split_policies (v1 `step3_03_listings_visibility` was applied and rolled back; see applied/step3-03-before.md) | 03 (v2) |
| Step 4 | step4_02_chat_rls | 02 |
| Step 4b | step4_06_match_trigger | 06 (v2: INSERT-only trigger + interest_cards update guard; v1 kept in `applied/06_matches_accept_path.v1-original.sql`) |
| Step 4b | step4_07_signup_trigger | 07 (real sign-up test passed, see applied/step4-signup-test.md) |
| Step 4c | step4_06b_match_pair_unique | 06b (`06b_matches_pair_unique.sql`) |
| Step 4c | Edge Function verify-selfie v19 | `functions/verify-selfie` (see applied/step4-functions.md) |
Real two-account test done (applied/step4-two-account-test.md): 99 pass, 2 findings with proposed fixes awaiting your decision: group_messages FK (group chat query fails PGRST200) and last-name visibility. Still NOT applied: 10, 11; send-push-notification (needs secret PUSH_WEBHOOK_SECRET set by Errol via a secure form); payments-selftest-tmp still exists as a 410 stub (delete in dashboard). Web build with Fix 05 + sign-up fields is on a Pages PREVIEW only (https://preview-step4.rhome-web-preview.pages.dev, deployment 1587b55f); production web deploy is still pending. Real sign-up test and a two-account match test are still needed. Follow-up 06b (unique index on least/greatest of matches) proposed. Recommended next order: web production deploy, then 11 (needs Vault key + deployed functions) and 10 (needs counsel decision).

## Edge Functions to deploy (only after Errol approves; copies in `functions/`)
Deploy `_shared/` with every function that imports it (`models.ts`, `pi-utils.ts`, `pushNotifications.ts`).
- Security: `verify-selfie` (now requires auth, returns 410), `send-push-notification` (**keep verify_jwt = true**; set secret `PUSH_WEBHOOK_SECRET`; new `pushOnly` flag used by the match-push trigger)
- Features: `send-group-invite`, `create-billing-portal-session`, `send-team-invite`, `recalculate-badges`, `analyze-chat-intent`
- Model ids (Sonnet 4.5 retired 2026-11-30): `ai-assistant`, `explain-match`, `pi-parse-preferences`, `pi-match-insight`, `ai-match-assistant`, `generate-daily-question`, `agent-pair-group`, `pi-auto-assemble`, `ai-neighborhood-info`, `neighborhood-chat`, `match-chat`, `ai-ask-about-profile`, `company-pair-group`, `analyze-chat-intent`. Smoke-test one `pi-rerank-deck` call afterwards (Sonnet 5.5 parameters are unverified).
- New: `purge-deleted-accounts` (dry-run by default; needs `PURGE_ENABLED=true` AND `dryRun:false`), `saved-search-alerts`, `staff-alert` (verify_jwt=false; secrets `STAFF_ALERT_*`, Resend key; then add DB webhooks on `contact_messages` and `beta_waitlist`)
- `calculate-match-scores` and `explain-match`: the repo copy is newer than what is deployed; get a real diff first with `supabase functions download` (the connector cannot read the deployed source).

## Web
`scripts/build-web.sh` (applies `config/site.json`) then the usual Pages deploy. Indexing stays OFF until `allowIndexing` is flipped in `config/site.json`.

## Not code (Errol)
Leaked-password protection and "Confirm email" toggle (Dashboard); real social URLs and mailbox for `config/site.json`; Stripe webhook registration; Maps key and leaked-key rotation; rhomeapp.io DNS/cert and DMARC; deleting the scratch/unknown functions (see `functions-inventory.md`); retention decision before the purge; Vault `service_role_key` secret.

## Step 4d (Dec 2, 2026 ET): applied after Errol's Yes
- 14 `14_open_groups_public_list.sql` (v2) APPLIED: signed-in-only `list_open_groups` RPC; 13 `13_role_authorization.sql` APPLIED unchanged: restrictive host-role policies on listings + helper functions; NEW `15_group_messages_sender_fk.sql` APPLIED: FK group_messages.sender_id -> public.users (group chat embed works).
- Last-name privacy (b) NOT applied: would break the deployed web build; plan in applied/step4-b-last-name-privacy-NOT-APPLIED.md. Records: applied/step4-14-*, step4-13-*, step4-a-*, tests/step4_13_*, step4_14_*, step4_15_*.


## DRAFTS FOR REVIEW from branch `role-separation` (Dec 2, 2026 ET; local only, NOT applied, need review + approval before apply)

Naming note: `15_group_messages_sender_fk.sql` was already applied under number 15. The birthday draft below also starts with 15 (name kept as requested); apply order is given here, not by number.

| Order | File | What | Risk | Notes |
|---|---|---|---|---|
| A | `16_display_name.sql` (+ `.rollback.sql`, `.test_always_aborts.sql`) | additive nullable `users.display_name` ("First L."), sync trigger from first_name/last_name/full_name, backfill, column grant | LOW (additive; revokes nothing) | **Apply BEFORE deploying the client build from this branch**: it selects `display_name`, and a column that is not granted fails the whole select. Tested only for the `compute_display_name` logic on a TEMP function (16 vectors, always-aborts). The real trigger, backfill and grant were not run. |
| B | `15_birthday_required_and_age_check.sql` (+ `.rollback.sql`, `.test_always_aborts.sql`) | client may set `users.birthday` only while NULL and only to an 18+ date; `submit_my_birthday(date)` flags under-18 (`account_restricted`, `under_18`; nothing deleted) | LOW-MEDIUM | **HOLD (Elon, Dec 2 11:08 AM ET): apply in the SAME WINDOW as the web deploy, rollback ready; do not apply alone.** The new client gates every account with no birthday (all 296) and calls `submit_my_birthday`; if the build is live first, the RPC is missing and those users are stuck on the birthday step. Tested on TEMP copies only (19/19, always aborts, nothing persisted). Real trigger and grants not run. Deleting minors and an RLS "no birthday, no app" gate are NOT in this draft. |
| C (later, separate, NOT drafted) | revoke SELECT on `users.last_name` and `users.full_name` from `authenticated` | the actual last-name privacy | **HIGH: breaks every reader still selecting them** | **Only after** (1) A is applied, (2) the web build from this branch is deployed to production and the old web build is gone (a deployed old bundle selects `full_name` and would break), (3) every file in `role-separation-map.md` section 9 is converted or moved to an RPC, (4) `profile_slug` / own-name reads use an own-row RPC (`get_my_user`). Remove them from `USER_PUBLIC_COLUMNS` in the same change. |

**Exact production counts (read-only SELECTs through the connector, Dec 2, 2026 11:15 AM ET; `public.users` joined to `auth.users` for the sign-in provider):**
393 accounts total (45 host, 348 renter; 0 with role admin or support; every account has an auth row).
No birthday = **296** (15 host, 281 renter) and **all 296 would be gated** by the new rule; 0 of them are admin/support, so **0 exempt**. The one `admin_users` row has no `public.users` row, so it is not in these counts.

| Role | email | google | apple | total |
|---|---|---|---|---|
| host | 13 | 1 | 1 | 15 |
| renter | 148 | 90 | 43 | 281 |
| **total** | **161** | **91** | **44** | **296** |

Renters at `onboarding_step = 'profile'`: **67** (all 67 also have no birthday, so they see the birthday step first, then the questionnaire). 0 accounts are already restricted or deleted; 0 accounts have a birthday that makes them under 18.

## Step 7 (Dec 2, 2026 ET): applied to production
| draft | migration | state |
|---|---|---|
| `17_restricted_accounts_hidden.sql` | `step7_17_restricted_accounts_hidden` | APPLIED |
| `15_birthday_required_and_age_check.sql` (v2) | `step7_15_birthday_required_and_age_check` | APPLIED |
| `18_private_helpers.sql` (+ `.rollback.sql`, `.test_always_aborts.sql`) | `step7_18_private_helpers` | APPLIED: moves `is_restricted`/`is_staff` to unexposed schema `private` (the public versions leaked staff/restricted status) |
Rollbacks: `applied/step7-rollback-15.sql`, `step7-rollback-17.sql`, `step7-rollback-18.sql`. Roll back 18 before 17 (18 moves the helpers that 17 uses). Records: `applied/step7-db-apply-15-17-18.md`, `applied/step7-web-deploy-and-smoke.md`.

Web deploy 60e189d3 (production `0f79340f-0953-46df-82d1-742aab5e7776`, Dec 2 2026 ET): see `applied/step7-web-deploy-60e189d3.md`. No new SQL drafts.

## Step 8 drafts (residuals from Elon's Dec 2 2026 12:30 PM ET order; local, NOT applied)
| File | What | Risk | Notes |
|---|---|---|---|
| `19_groups_address_visibility.sql` (+ rollback, `.test_always_aborts.sql`) | one RESTRICTIVE select policy on `groups`: a group that has a `listing_address` is visible only to creator, host, assembling agent, active member, pending invitee, staff | LOW (no data, no client change) | Test 15/15 PASS on prod (always aborts). **Product decision needed:** this does not implement "address hidden until the host accepts" (`address_revealed`). |
| `20_service_writes_skip_restricted.sql` (+ rollback, `.test_always_aborts.sql`) | BEFORE INSERT backstop: service-role writes to notifications, match_scores, ai_group_suggestions are dropped, pi_auto_group_members raises, when the target is a paused account; staff and account notices exempt | LOW-MEDIUM (drops rows silently by design) | Test 18/18 PASS on prod (always aborts). The Edge Function code changes (`supabase/functions/_shared/restricted.ts` and 22 functions) are the primary fix and need a deploy. |
Check plan: `19-20-baseline-check-plan.md`. Last-name plan: `plan-last-name-privacy.md`. Photo buckets: `options-public-photo-buckets.md`.
