# Rhome feature switch audit (onboard-fix-1215, Dec 22 2026)

Read from the code on branch `onboard-fix-1215` (base 7a9288c0, fixes-1215b). Nothing was deployed, no preview was built,
and no switch was flipped. Defaults below are the code defaults; a build can override most of them with the listed env var.

## Switches that are OFF and wait on a database draft (turn on one at a time, only after the draft is applied)

| Switch | Default | Needs first | Client env override |
|---|---|---|---|
| HOST_ROOMMATE_PROFILE_ENABLED | off | draft 191 (users.roommate_profile_visible + RPCs) | EXPO_PUBLIC_HOST_ROOMMATE_PROFILE_ENABLED |
| LIVE_IN_HOST_MATCHING_ENABLED | off | draft 192 + livein-host-score Edge Function; turn on together with host roommate profile | EXPO_PUBLIC_LIVE_IN_HOST_MATCHING_ENABLED |
| MATCHING_GAPS_ENABLED | off | draft 193 (budget_no_limit, lease_flexible, listing lease terms, ideal renter prefs) | EXPO_PUBLIC_MATCHING_GAPS_ENABLED |
| HOST_MATCH_ALERTS_ENABLED | off | draft 193 + cron schedule; notify-host-match-alerts | EXPO_PUBLIC_HOST_MATCH_ALERTS_ENABLED |
| ROOMS_FOR_RENT_ENABLED | off | draft 195 (per-room pricing); Edge env ROOMS_FOR_RENT_ENABLED | EXPO_PUBLIC_ROOMS_FOR_RENT_ENABLED |
| RENTER_PAYWALL_ENABLED (Plus/Elite gates) | off | renter-plans draft + server app_config.renter_paywall_enabled; stays off until Errol says go | EXPO_PUBLIC_RENTER_PAYWALL_ENABLED |
| ONBOARDING_AREA_COUNTS_ENABLED | off | draft 68 (onboarding_area_counts RPC) | none (constant) |

Note: the "no move-in date step" problem came from tying the move-in date to MATCHING_GAPS_ENABLED. This branch now always asks
renters for the move-in date (profiles.move_in_date already exists) and, while the flag is off, asks only for the date and saves only that column.

## Switches that are OFF for product / legal reasons (not database-bound)

| Switch | Default | Note |
|---|---|---|
| AFFILIATE_PROGRAM_ENABLED | off | EXPO_PUBLIC_AFFILIATE_PROGRAM_ENABLED |
| AGENT_COMPANY_ENABLED | off | agent/company tools, EXPO_PUBLIC_AGENT_COMPANY_ENABLED |
| PHONE_VERIFICATION_SWITCH / SELFIE_CHECK_SWITCH | off | also need Legal consent status (verificationFlags.ts) |
| ENHANCED_CHECK_ENABLED | off | constant |
| PREFERENCE_MODEL_ENABLED | off | learned preference table is empty |
| RENTER_PAYMENTS_ENABLED / RENTER_PAID_PLANS_ENABLED | off | constants in pricing.ts |
| BACKGROUND_CHECK_REQUIREMENT_ENABLED | off | constant |

## Switches that are ON today

| Switch | Default |
|---|---|
| GENDER_PREFERENCES_ENABLED (roommate matching only) | on |
| HOST_RENTER_BROWSE_ENABLED | on |
| HOST_PI_RANKING_ENABLED | on |
| RENTER_PROFILE_BOOST_ENABLED | on (kill switch = false) |
| SUPER_INTEREST_ENABLED | on (kill switch = false) |
| MATCHING_FLAGS.ageZodiacOptIn | on |
| TOP_UP_FLAGS.enabled | on in build |
| OUTCOME_FEES_ENABLED / PER_CLAIM_CHARGES_ENABLED | always off, not switchable |

## Suggested order for the preview (one switch per preview build, check, then next)

1. Nothing on: confirm the onboarding fixes in this branch (room type saves, reload keeps progress, move-in date step).
2. ROOMS_FOR_RENT_ENABLED (after draft 195).
3. HOST_ROOMMATE_PROFILE_ENABLED (after draft 191), then LIVE_IN_HOST_MATCHING_ENABLED (after draft 192).
4. MATCHING_GAPS_ENABLED (after draft 193), then HOST_MATCH_ALERTS_ENABLED.
5. RENTER_PAYWALL_ENABLED last, and only when Errol says go.

Every draft above is still PROPOSED_NOT_APPLIED in supabase/drafts. Applying any of them to production needs Errol's approval.
