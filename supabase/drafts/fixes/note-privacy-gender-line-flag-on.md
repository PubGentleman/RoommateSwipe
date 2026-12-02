# Privacy / Terms gender wording with the roommate preference ON: proposal for Legal (Dec 2 2026, ~3:50 PM ET) - engineering draft, not attorney-reviewed
## Why this note exists
Legal approved (2:45 PM) this Privacy sentence for the optional gender field: "Gender is optional (Female, Male or Prefer not to say); it is not shown to other users and is not used to match you or filter your results, and if we ever add a gender-based matching setting we will update this policy first." (FALLBACK: "...is not used to match you or filter your results.")
Forever's 3:09 PM direction turns the roommate gender preference ON. With it on, "is not used to match you or filter your results" is FALSE: gender decides (a) who an opted-in person sees and (b) whether people with their own preference see you. Legal's own condition was "turning the preference on needs Legal review, a server-side filter and new wording". The server-side filter is built (draft 52, not applied). This is the new wording to review.

## Privacy sentence: three build variants (`constants/genderFieldCopy.ts`, `GENDER_PRIVACY_VARIANT`; Legal's 3:31 PM direction: do NOT ship the Privacy page with the Gender section removed while the field/preference is live)
- FULL (`'full'`, branch `web-candidate-deletion-gender-on`): "Gender is optional and self-reported, and we do not verify it. It is not shown on your profile. We use it only for roommate matching, to apply a roommate gender preference that you or another person chooses. We do not use it for listings, and we do not send it to analytics, advertising partners or AI services."
- INTERIM (`'interim'`, branch `web-candidate-interim-privacy`): the same sentence ending "...and we do not send it to analytics or advertising partners." (no AI clause). May ship only if every claim is true on deploy day: see `note-privacy-gender-claims-evidence.md`.
- REMOVED (`'removed'`, branch `web-candidate-fallback-no-gender-privacy`): section dropped. LAST RESORT only.
The 2:45 PM sentence ("...is not used to match you or filter your results...") is false with the preference on and exists in no variant (a test enforces it).

## Setting help text (`GENDER_PREFERENCE_HELP`, Legal's exact text, 3:30 PM)
"Optional. If you choose a preference, you won't see people who haven't shared a gender, and they won't see you. Your gender also decides whether people with their own preference can see you. Skipping means no preference."
## Gender field help (`GENDER_FIELD.help`, Legal's exact text)
"Optional. You can skip it, change it or clear it any time. If you skip it, people who chose a roommate gender preference won't see you."
## One-time confirm step (`GENDER_PREFERENCE_CONFIRM`)
The first time a person turns a roommate gender preference on (none/any -> a real preference), web and native show the help text above with Confirm / Cancel. Nothing is saved until Confirm. It is remembered per person per device/browser (`utils/genderPreferenceConfirm.ts`); switching between preferences or turning it off never asks. Existing profiles that already hold a preference (14 in prod today) are not asked retroactively.
## Terms lines (Legal's exact text, 3:30 PM)
"Gender is optional and self-reported. Rhome does not verify it. Roommate gender preferences are chosen by users for sharing a home, and Rhome does not endorse or encourage them. We may change or remove this setting at any time."
Plus, in the conduct section (both Terms screens): "Harassing or discriminating against someone because they are trans or nonbinary breaches these Terms."

## Claim-by-claim check against what ships (SUPERSEDED for the Privacy claims by `note-privacy-gender-claims-evidence.md`, which checks LIVE prod and the deployed Edge Function versions; the "Yes as built" rows below are about the repo, not about what is deployed today)
| Claim | True today? | Evidence |
|---|---|---|
| Optional, can skip, change, clear | Yes (gender-field branch) | `tests/genderField.test.ts` |
| Self-reported, not verified | Yes | no verification step exists |
| Not shown on your profile | Yes in the app UI | `tests/genderPrivate.test.ts`: no client reads another user's gender; host surfaces never show it. NOT API-private until draft 37 is applied (signed-in users can still read `users.gender` through the API; prod has 0 values stored today). |
| Used only for roommate matching, to apply a preference you or another person chooses | Yes | roommate deck + group suggestions (draft 52 filter), pi-auto-assemble; `tests/genderPreferenceOn.test.ts`, `tests/genderGuardrails.test.ts` (callers scan) |
| Not used for listings | Yes | tenant-gender listing code removed; pi-host-matchmaker pinned to 'any'; tests fail if gender can filter/rank a listing or host deck |
| Not sent to analytics, advertising partners or AI services | Yes as built | AI prompt allowlists exclude it (`tests/genderField.test.ts`, `acceptance.test.ts` leak tests); agent-pair-group prompt trimmed; pi-auto-assemble uses it deterministically only. Needs the Edge Function deploys. |

## Words I deliberately did NOT use (cannot be proven today)
- "private", "private by default", "never shown to other users", "never": the household preference, the opt-in flag and `pi_auto_groups.gender_composition` (shown to other renters as a household composition on group invites) are still readable by signed-in users, and `users.gender` is readable until draft 37 is applied.
- "only you can see it": same reason.
- Any retention promise.
If Legal wants the stronger "not shown to other users" sentence, the conditions are: draft 37 applied; composition display removed or approved; columns revoked or approved.

## Open questions for the attorney (carried over, now sharper)
1. Is an opt-in, reciprocal roommate gender preference (a person who sets it also stops seeing, and being seen by, people who have not shared a gender) acceptable for live-in roommate matching under NYS/NYC law, given the whole-unit/host-deck exclusion?
2. Is the plain "you won't see them and they won't see you" wording (now in the help texts) enough disclosure for the reciprocal effect on someone who skipped gender?
3. The Female/Male/Prefer-not-to-say field has no nonbinary or self-describe option (Errol's choice). The preference options are Male only / Female only / Same gender (the nonbinary-inclusive option exists in the server code but is not offered in the UI).
4. Residual probing risk of the server filter (see `note-gender-preference-flag-plan.md`).
5. Terms wording: now "does not endorse or encourage them" (Legal's text).

## What the web Privacy page shows in the candidate build
Section "Gender (optional)" = the proposed sentence above. Everything else on the page is unchanged from the deletion-text branch (deletion paragraph, "Profile details: ... roommate preferences", "We share information with other users only as the app shows"). If Legal does not approve the sentence, the fallback is to delete the whole "Gender (optional)" section (one constant) rather than ship a false or unapproved claim; nothing else on the page mentions gender.

## Record of the owner's words (as reported by Elon, Dec 2 2026; recorded for Legal)
Reported by Elon (CEO agent) as written to him directly by Forever/Errol; I have not seen Errol's original messages myself:
- 3:09 PM ET: "please stop holding features out of the build because you want me to contact an attorney"
- After Elon told him the roommate gender preference was the one risk to know and that Legal rated it YELLOW, in answer to the deploy question: "Yes, deploy the delete wording web update with all features on"
Scope built: live-in roommate matching only; never whole-unit listings or host decks; NYC beta. Legal's wording edits (approve with edits, ~3:29 PM) applied; Privacy gender section ships in the FALLBACK variant (removed) at the first web deploy, sentence follows in the next release after the Edge Function deploys.

## Owner's own words in the CTO chat (Dec 2 2026, 3:31 PM ET)
Errol Brown (Forever), directly in the CTO chat (message t352u): "accept legal risk". Recorded as his explicit acceptance of the legal risk of turning on the roommate gender preference. Scope as understood: live-in roommate matching only, NYC beta, gender never on listings or host decks, Legal's must-haves still apply. Attorney questions remain open (hard vs soft filter, skipped/nonbinary users, binary-only field, probing by toggling).

## Exact quotes for Legal (recorded 3:35 PM ET Dec 2 2026)
Legal's question/condition (Dec 2, ~3:29 PM ET): "Turning it on before a NY attorney reviews it is a legal-risk acceptance that only Errol makes, in his own words or signature... Ask Elon to get Errol's explicit written yes, limited to live-in roommate matching, NYC beta only."
What Errol was told in the CTO chat (3:29 PM ET): "Turning on the roommate gender preference before a New York attorney reviews it means accepting some legal risk. Legal says only you can accept that risk, in your own words... limited to live-in roommate matching in the NYC beta."
Errol's exact reply in the CTO chat, 3:31 PM ET, message t352u: "accept legal risk"
Legal's reading (3:31 PM ET): counts for the gender preference; scope = live-in roommate matching only, NYC beta, never listings or host decks, Legal's must-haves apply, attorney questions open. It does NOT cover shipping Privacy text with false claims: every sentence must be accurate on deploy day. Legal also does not approve shipping the field live with no Privacy text; interim sentence (no AI clause) allowed only if each claim is verified true at deploy.

## Attorney list: additions from Legal's 3:30 PM edits (Dec 2 2026)
1. Hard vs soft filter: the preference is a HARD filter (you do not see, and are not seen by, people who do not match, including people who skipped gender). Is a hard filter acceptable, or should it be a soft ranking preference?
2. Skipped and nonbinary users: a person who skips gender (or picks Prefer not to say) is invisible to everyone with a preference. Disclosure is in the two help texts and the one-time confirm step. Is that enough?
3. Binary-only field: Female / Male / Prefer not to say, no nonbinary or self-describe option (Errol's choice). The preference options are Male only / Female only / Same gender.
4. Probing by toggling the setting: a person can turn the preference on and off and watch who appears/disappears to infer others' gender. FOLLOW-UP (not built, applied draft 52 unchanged): log filter use and rate-limit/flag toggling.
5. Terms: "does not endorse or encourage them" and the trans/nonbinary harassment sentence.
6. Existing preferences: 14 existing profiles hold a non-"any" preference chosen before the one-time confirm step existed; none of those 14 users has a gender stored. Should they be asked to confirm?

