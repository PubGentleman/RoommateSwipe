# Host roommate profile ("Show my roommate profile") — LOCAL BUILD, not shipped

Approved by Errol, Dec 14 2026. Branch `host-roommate-profile-1214` (from ship-1214b 89afba26).

## What it does
- Hosts (users.role = 'host', not agent/company) in **renter mode** get a "Show my roommate profile" switch on Profile (web: renter Profile page; iOS: Profile tab). OFF by default.
- Turning it on: incomplete roommate profile (photo, budget, where to live, lifestyle) → "Finish your roommate profile first" → existing questionnaire → back on Profile the flow continues automatically → "Keep your listing live?" (Keep it live = default; "Pause my listing(s)" uses the existing pause: is_paused = true, is_active = true). No live listing → it just turns on.
- Tip when a listing says the host lives there: "Your listing already finds you roommates. Turn this on only if you're also looking for a new place."
- While on: in other renters' Roommates deck, group suggestions, Pi matching (calculate-match-scores, pi-auto-assemble, notify-new-matches), the server gender filter and pet-flag RPCs, with an "Also hosting" tag on web and iOS cards.
- Own listings never come back to them: Explore (web + iOS), For You recommendations, Pi listing picks (ai-match-assistant; ai-assistant already did), group apartment suggestions (app + match-groups-to-listings already did).
- Off at any time; off removes them from every roommate query on the next load (all filter on the column server-side).
- Host-side screens (Browse renters, pi-host-matchmaker) are unchanged: still renters only.

## Rollout switch
`HOST_ROOMMATE_PROFILE_ENABLED` in `supabase/functions/_shared/featureFlags.ts` = **false**. While false: switch hidden, every query is the old role = 'renter', nothing touches the new column, so the code can ship before the migration. Build override: `EXPO_PUBLIC_HOST_ROOMMATE_PROFILE_ENABLED=true`; Edge Function override: env `HOST_ROOMMATE_PROFILE_ENABLED=true`.
The switch also hides itself if get_my_user has no `roommate_profile_visible` field (migration not applied).

## Database (draft 191, NOT applied)
- `supabase/drafts/191_host_roommate_profile_PROPOSED_NOT_APPLIED.sql` and `...rollback_PROPOSED_NOT_APPLIED.sql`
- Local stub test (never production): `supabase/drafts/191_local_test/run_local_test.sql` — passed on a throwaway local Postgres 17.

## Paywall hook (renter plans branch, RENTER_PAYWALL_ENABLED OFF)
Use `countsAsRenterForRoommateGates(user)` from `supabase/functions/_shared/hostRoommate.ts` for every roommate gate (swiping/matching, roommate chats, groups, Pi, phone/email sharing): renters and opted-in hosts both count. Their host plan does not cover roommate features. Renter-to-host contact stays free. Server gates should read `users.roommate_profile_visible` with role = 'host'.

## To ship
1. Owner's go → apply draft 191.
2. Deploy Edge Functions: calculate-match-scores, pi-auto-assemble, notify-new-matches, ai-match-assistant.
3. Flip HOST_ROOMMATE_PROFILE_ENABLED to true → web deploy + OTA (preview first). No native build needed.
