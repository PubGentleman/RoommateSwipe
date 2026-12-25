/**
 * Every user-facing string of the birthday gate (screens/auth/BirthdayGateScreen.tsx) lives here, so copy can be swapped in one place.
 * Confirm / under-18 / invalid-date copy: Editor's final copy, Dec 2 2026. Strings marked "(interim)" were not in the Editor's set and
 * are the previous wording; send replacements and they go here.
 *
 * Contact line/button: intentionally absent (Legal: no confirmed, monitored contact route yet). There is no in-app support route a gated user can reach (the gate renders instead of the
 * navigator, and `SupportChat` needs an existing conversation); do NOT link the unconfirmed public inbox address. When a real route
 * exists, add `contactLabel` to `underAge` and render a button for it in BirthdayGateScreen.
 */
export const BIRTHDAY_GATE_COPY = {
  confirm: {
    title: 'Confirm your birthday',
    // [FOR COUNSEL] Legal's wording, Dec 2 2026 11:29 AM ET (Editor's text of 11:14 AM with "confirm you meet our age requirement"). Verified in code (role-separation-map.md 9.2): age-range matching is OFF by default
    // (profiles.age_range_opt_in NOT NULL DEFAULT false; 0 of 241 profiles opted in; toggle in components/MatchingExtrasOptIn.tsx), and the birthday
    // feeds matching only for people who turned it on (supabase/functions/_shared/matching/ageZodiac.ts). The birthday also counts toward the
    // profile-completion meters (own view only); that use is not in this line but is in the proposed Privacy sentence.
    body: "Rhome is for adults 18 and older, so we're asking for your birthday once to confirm you meet our age requirement. Nothing in your account is deleted or changed. If you turn on age-range matching, we'll also use your birthday to improve your matches.",
    fieldLabel: 'Your birthday',
    button: 'Confirm',
  },
  underAge: {
    title: 'You must be 18 or older to use Rhome',
    // Legal: no "Nothing has been deleted" and no "contact us" (no confirmed, monitored contact route yet; do not link the public inbox).
    body: "Rhome is for adults 18 and older, so we've paused your account for now.",
  },
  // [FOR COUNSEL] Wording for an account the server paused for any reason other than the age check (e.g. an admin action): Editor's proposal (Dec 2 2026 1:26 PM ET),
  // Legal approved with one edit to the body (1:27 PM ET). To change it, swap the two strings below and nothing else. No reason, no age wording and no contact line on purpose. Shown only when the
  // server flags say "paused" and the reason is not under_18 (screens/auth/BirthdayGateScreen.tsx); the age wording above must NEVER appear here.
  restricted: {
    title: 'Account paused for review',
    body: "Your Rhome account is paused and can't be used at this time.",
  },
  errors: {
    invalidDate: 'Please enter a real date, like 04/15/1990.',
    alreadySet: 'A birthday is already on file for this account. Sign out and sign in again.', // (interim)
    saveFailed: 'Could not save your birthday. Check your connection and try again.', // (interim)
  },
  signOut: 'Sign out',
  picker: { placeholder: 'Select your birthday', title: 'Your birthday' }, // (interim)
} as const;

/**
 * NOT RENDERED YET. Render this line on the paused screen only once the server-side restriction (draft 17) is applied: today "paused" is
 * enforced by the client gate and by hiding the user from host browse only, so the sentence would not be literally true for every surface.
 * tests/onboardingGate.test.ts fails if the screen imports or renders it before then.
 */
export const PAUSED_NOT_VISIBLE_LINE = 'Your profile is not visible to other users.';
