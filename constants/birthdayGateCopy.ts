/**
 * Every user-facing string of the birthday gate (screens/auth/BirthdayGateScreen.tsx) lives here, so copy can be swapped in one place.
 * Confirm / under-18 / invalid-date copy: Editor's final copy, Dec 2 2026. Strings marked "(interim)" were not in the Editor's set and
 * are the previous wording; send replacements and they go here.
 *
 * Contact button: intentionally absent. There is no in-app support route a gated user can reach (the gate renders instead of the
 * navigator, and `SupportChat` needs an existing conversation); do NOT link the unconfirmed public inbox address. When a real route
 * exists, add `contactLabel` to `underAge` and render a button for it in BirthdayGateScreen.
 */
export const BIRTHDAY_GATE_COPY = {
  confirm: {
    title: 'Confirm your birthday',
    // [FOR COUNSEL] "we use it only to confirm your age": check against the real uses before this ships (see role-separation-map.md section 9.2):
    // the birthday is also (a) the source of the age used by the OPT-IN age-range matching boost, only for people who turned that on
    // (supabase/functions/_shared/matching/ageZodiac.ts), and (b) counted in the profile-completion meters. It is not used for ads or analytics.
    body: "Rhome is for adults 18 and older, so we're asking for your birthday once. Nothing in your account is deleted or changed, and we use it only to confirm your age.",
    fieldLabel: 'Your birthday',
    button: 'Confirm',
  },
  underAge: {
    title: "We've paused your account",
    body: "Rhome is for adults 18 and older, so we've paused your account for now. Nothing has been deleted. If you think this is a mistake, please contact us.",
  },
  errors: {
    invalidDate: 'Please enter a real date, like 04/15/1990.',
    alreadySet: 'A birthday is already on file for this account. Sign out and sign in again.', // (interim)
    saveFailed: 'Could not save your birthday. Check your connection and try again.', // (interim)
  },
  signOut: 'Sign out', // (interim)
  picker: { placeholder: 'Select your birthday', title: 'Your birthday' }, // (interim)
} as const;
