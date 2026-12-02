# Plan: last-name privacy (display_name switch). PLAN ONLY, nothing applied (Dec 2 2026, ET)

Goal: other people see "First L." and never a last name or full name. Your own name still shows in full to you.

## 1. Where things stand (verified)
- Draft 16 is APPLIED on prod: `users.display_name`, `compute_display_name()`, sync trigger `users_sync_display_name` (SECURITY DEFINER), backfill, column grant. It revoked nothing.
- The web client in branch `role-separation` (`utils/displayName.ts`, `lib/publicColumns.ts`) shows other people's names from `display_name` and selects it. `full_name`, `first_name`, `last_name` are still in `USER_PUBLIC_COLUMNS`, so any signed-in user can still `select full_name, last_name` from any `users` row. The privacy goal is NOT met until the revoke below.
- Read-only catalog scan of prod (public/private schemas):
  - Functions whose body mentions full_name/last_name: `admin_list_reports`, `admin_search_users` (both SECURITY DEFINER, staff), `handle_auth_user_created` (sign-up trigger), `users_sync_display_name`, `generate_profile_slug`. No view and no RLS policy mentions them.
  - Other columns that carry a person's name: `users.profile_slug` (derived from full_name, public column), `listings.host_name` (copy of the host name, readable with active listings), `team_members.full_name`, `agent_group_invites.agent_name`, `existing_roommates.first_name` (first name only).
- Client files still reading `full_name`/`last_name` are listed in `role-separation-map.md` 9.4. Intended own-name or staff uses stay. To review before the revoke: `piMatchingService`, `PiGroupInviteScreen`, `PiReplacementVoteScreen`, `PiClaimedGroupDetailScreen`, `CompanyListingAIScreen`, `AIGroupInviteScreen`, `WebAIAssistantScreen`, `WebChatScreen`/`WebMessagesScreen` (types), `TourEventCard`, `WebWriteTestimonialScreen` (types).
- Server-side surfaces that still SEND a full name to other people (service-role Edge Functions; a column revoke does NOT affect them, `service_role` keeps its grants):
  `pi-auto-notify`, `pi-auto-assemble`, `pi-auto-expire`, `pi-host-matchmaker`, `agent-pair-group`, `company-pair-group`, `generate-group-suggestions`, `send-push-notification` (sender name in push text), `send-group-invite` (inviter name in an email/SMS to an outside person), `send-team-invite`. The affiliate emails go to affiliates about themselves (not in scope).

## 2. What changes, by layer
**Columns / policies (one migration, "C", HIGH risk, the only breaking step)**
- `revoke select (last_name, full_name) on public.users from authenticated` (and `anon` if it was ever granted; check `information_schema.column_privileges`). Keep `first_name` (needed for "First" and already public), keep `display_name`.
- No RLS policy change is needed (RLS is row-level; this is a column grant). Draft 17 policies are untouched.
- `profile_slug`: pick one rule BEFORE the revoke: (a) regenerate slugs from `display_name` + short random suffix for everyone with `public_profile_enabled`, or (b) stop exposing `profile_slug` and use an opaque id. Today a slug can contain the last name. Needs a backfill (UPDATE on `users`, fires the updated_at trigger) and a redirect plan if old slugs were shared.
- `listings.host_name`: backfill to display_name style ("First L.") and have the creating code write display_name. One UPDATE on `listings`. For company/agency listings the business name is fine.
- `team_members.full_name`, `agent_group_invites.agent_name`: only team/agency members and the invited renter can read them (own-table policies); decide whether a professional full name is OK for hosts/agents (product call, see questions).

**RPCs (before the revoke, additive, no break)**
- `get_my_user()` / `get_my_profile()` already return the caller's own full row (SECURITY DEFINER), so own-name screens keep working. Check every own-name read goes through them or reads the session metadata, not `from('users').select('full_name')` for `auth.uid()`: after the revoke even your own row cannot be read by column select. This is the most likely thing to break (AuthContext, ProfileScreen, Settings, host onboarding, `_hostAccount`).
- Staff: `admin_search_users` and `admin_list_reports` are SECURITY DEFINER and keep full names. The admin screens that still do a direct `users.select('full_name')` (AdminUsersScreen, AdminModerationScreen, AdminSupportScreen, AdminAffiliatePayoutsScreen, adminService) need an admin RPC or must move to these two. This is a prerequisite: staff would otherwise lose names.
- Optional: `get_public_person(p_id uuid)` returning id, display_name, avatar, only for visible users. Not required if all readers use `display_name`.

**Edge Functions (code, deploy after approval)**
- Replace `full_name` in notification/push/email text built for OTHER people with a shared `displayNameOf()` (a Deno copy of `utils/displayName.ts`, one file `_shared/displayName.ts`). The 10 functions above. `send-group-invite` to an outside email: product decision whether a stranger sees "Ann Smith invited you" (common for invites) or "Ann S.".
- Not tied to the revoke; can ship any time after the client (no DB dependency since `display_name` exists).

**Client**
- Finish the review list in section 1, remove `full_name`/`last_name` from `USER_PUBLIC_COLUMNS` and from `tests/fixtures/full_name_readers.txt` in the SAME commit as the migration is approved; `tests/privacyColumns.test.ts` and `tests/displayName.test.ts` then enforce it.

## 3. Rollout order
1. (done) Draft 16 applied. 2. Confirm the deployed web build already selects `display_name` for other people (it is the build from `60e189d3` or later; verify by grepping the live bundle for `display_name` and for remaining `full_name` selects on non-own screens).
3. Ship the cleanup build: remaining screens converted, admin screens on RPCs, own-name reads through RPCs, `profile_slug`/`listings.host_name` decisions implemented (backfills as separate, reversible migrations with before/after counts).
4. Deploy the Edge Function changes (name text for other people).
5. Wait until no old web bundle is cached in the wild: purge the Cloudflare cache, bump the service worker/version, and wait one cache lifetime (and force an update for the native app version if any build selects `full_name`; native builds in stores cannot be forced: either keep the revoke behind a min-app-version gate or accept breakage for old builds, decision for Elon).
6. Run the revoke migration C in a quiet window, with the always-aborting test first (as `anon`, `authenticated` other-user, own-user via RPC, staff via RPC, service_role).
7. Smoke: sign in as renter, host, agent, admin; open deck, chat, groups, profile, admin users list, reports.
Checks per step: 161-table count before/after (should not change), `pg_policies`/`column_privileges` snapshot, error-rate in Supabase API logs for "permission denied for table users" for 30 minutes.

## 4. Risks
- HIGH: any query that names `full_name`/`last_name` for another user (or for yourself by column) fails the WHOLE select with "permission denied" (not just that column). One missed file can blank a screen (deck, chat list). Mitigation: the reader test, `select *` is already banned on users, staged build, API-log watch.
- Old cached bundles and native builds still selecting the columns break on revoke (see step 5).
- Admin tooling loses names unless moved to RPCs first.
- `display_name` quality: single-word names ("Cher"), non-Latin names, two people "Alex K." in one chat (ambiguous, acceptable but note it), users who typed a nickname as last name. Edit path: the trigger recomputes when first/last/full change.
- Slug/host_name/team name leaks remain if skipped: the revoke alone does not make last names private.
- Search by last name (admin or user search) stops working for non-staff: confirm no user-facing search uses `full_name`.
- Hosts and agents may WANT to show a full professional name; showing only "First L." could hurt trust on listings (product question).

## 5. Rollback
- Revoke: `grant select (last_name, full_name) on public.users to authenticated;` (instant, no data touched). Keep it in a `step9-rollback-C.sql` next to the migration, tested the same way.
- Backfills (slug, host_name): store the old values in a temp table `private.slug_backup_*` or the migration's `applied/*-before.json` before the UPDATE; rollback restores from it. Because shared slugs may already be out, never reuse a slug for someone else.
- Edge Functions: redeploy the previous version (the repo commit before the change).
- Client: previous web deploy (Cloudflare Pages rollback by deployment id; `0f79340f-...` is the current production deployment).

## 6. Decisions needed from Elon
1. Do hosts/agents/companies show a full professional name, or "First L." like renters?
2. `profile_slug`: regenerate from display_name plus random suffix, or opaque id? (old shared links break)
3. Invites to people outside the app (`send-group-invite`, `send-team-invite`): full name or "First L."?
4. Native builds: can old app versions break at revoke time, or do we gate on minimum version first?
5. Who may see a last name inside a confirmed group/match (some products reveal after a match)? Today the plan assumes never from the API; reveal would need an RPC with a membership check.
