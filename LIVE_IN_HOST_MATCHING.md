# Live-in host matching (local only, behind LIVE_IN_HOST_MATCHING_ENABLED = false)

Branch livein-host-matching-1215 (on top of host-roommate-profile-1214 / draft 191). Nothing deployed, nothing applied.

## What it does

1. **"What are you looking for?"** The first time a host (not agent/company) opens renter mode: "A whole apartment" or "A room with roommates".
   - Whole apartment: budget, neighborhoods, move-in date, written to the same renter search fields a renter's own answer writes (apartment_search_type / listing_type_preference = entire_apartment), so Explore, Apartment fit and Pi apartment picks treat them like any whole-apartment renter. No roommate questions, the "Show my roommate profile" switch is hidden (client and loadHostRoommateState), the RPC also turns roommate_profile_visible off. Listings are untouched.
   - Room with roommates: points to the existing "Show my roommate profile" switch (draft 191).
   - Stored server-side in users.host_renter_search (draft 192) through set_my_host_renter_search. Changeable on Profile ("What you're looking for" / Change), web and iOS.
   - Files: components/HostRenterSearchPrompt.tsx (mounted once in App.tsx; setting row on ProfileScreen + WebProfileScreen), services/liveInHostService.ts.
2. **"About you" in the listing flow** when a host answers "Yes, I live here" (room / shared room, individual host): the renter lifestyle questions (sleep, tidiness, noise, guests, smoking, drinking, pets, WFH days, dealbreakers, optional roommate preference only while GENDER_PREFERENCES_ENABLED). Budget / neighborhoods / move-in are not asked. Answers save to the host's own profiles row in the renter columns, so a later roommate profile has them; profiles.host_about_you_at is set by mark_my_host_about_you. Editing the listing shows the saved answers. Non-live-in hosts never see it.
   - Files: components/LiveInHostAboutYou.tsx; wired into screens/web/WebCreateListingScreen.tsx and screens/host/CreateEditListingScreen.tsx.
3. **Scores.** On a live-in listing the renter sees "Apartment fit X%" and "You & the host Y%" (card + detail, web and iOS); tapping Y opens the breakdown (category bands and short reasons, never raw answers). The host sees "You & them Y%" on each interested renter (Inquiries, web and iOS).
   - Y = scoreMatch from supabase/functions/_shared/matching on the two living-together profiles (location, budget, move-in, trains, commute removed; those are Apartment fit). No fork.
   - Computed server-side in the livein-host-score Edge Function, with the viewer's own sliders x learned model (combineMultipliers).
   - Gender: the existing roommate pair rule (householdGenderOk mirrors private.roommate_pair_gender_ok). A failing pair gets no host score (indistinguishable from "no answers"); the listing is never hidden or labelled. Gender is never a scoring input and is not sent to Pi for this.
   - No live-in host, or the host has not answered About you (marker + 3 core answers), or too few shared answers (confidence < 0.3): only Apartment fit shows.
   - Hook for "You & the household": scoreHouseholdMembers (host only today; not built).
   - Files: supabase/functions/_shared/liveInHost.ts, supabase/functions/livein-host-score/index.ts, components/HostMatchScore.tsx, services/liveInScoreService.ts.
4. **AI match learning** (owner, Dec 15 12:14 AM). Same pipeline, no new tables: match_learning_signals rows + learnPreferenceModel -> match_preference_models (smart-v1), which already feeds scoring.
   - Live-in host: Accept on an interested renter = like, Decline = pass (from acceptInterestCard / rejectInterestCard). Replies and matches are added later by the existing triggers, which copy the pair's features. Host browse-renters has no saved swipes, so nothing there.
   - Renter: "I'm Interested" or Save on a live-in listing counts as a like only if they opened the "You & the host" breakdown first (otherwise it is mostly about the apartment); "Not my kind of household" in the breakdown is an explicit pass. Explore has no listing skip.
   - Only household-category features are stored, so apartment-fit reactions are not counted twice. One swipe-type signal per pair. Server checks: flag, live-in listing, host answered, gender rule, the caller is the card recipient (host events).
   - The host's learned model then changes their "You & them" scores; the renter's changes their roommate scores everywhere.
   - match_weight_profiles.learned_weights (old swipe_analytics path) is not used by scoring and is not touched.

## Flags
- supabase/functions/_shared/featureFlags.ts LIVE_IN_HOST_MATCHING_ENABLED = false (Edge Function also honors env LIVE_IN_HOST_MATCHING_ENABLED=true).
- constants/liveInHostFlag.ts (client), EXPO_PUBLIC_LIVE_IN_HOST_MATCHING_ENABLED=true overrides for a preview build.
- Flag off: no prompt, no About you, no score calls, no signals; the Edge Function returns empty scores and records nothing.

## Migration (draft, NOT applied)
- supabase/drafts/192_livein_host_matching_PROPOSED_NOT_APPLIED.sql (needs 191 first)
- supabase/drafts/192_livein_host_matching.rollback_PROPOSED_NOT_APPLIED.sql
- supabase/drafts/192_local_test/ (passed on a throwaway local Postgres 17)
- Without 192 the app hides the prompt (column missing from get_my_user) and still saves About you answers (marker RPC skipped).

## Ship steps (each needs Errol's ok)
1. Apply draft 191, then 192 (copy into supabase/migrations with a timestamp).
2. Deploy the livein-host-score Edge Function (leave its flag off), set env LIVE_IN_HOST_MATCHING_ENABLED=true when ready.
3. Flip HOST_ROOMMATE_PROFILE_ENABLED and LIVE_IN_HOST_MATCHING_ENABLED (shared + client) in one commit.
4. Web deploy and an OTA to preview first. JS only: no native build.

## Tests
tests/liveInHost1215.test.ts (38 tests) plus the existing guardrail suites (genderGuardrails, restrictedEdgeFunctions).
Screenshots: /workspace/liveinhost-shots/ (scripts lih.mjs / shots.mjs, mocked Supabase, local web export).
