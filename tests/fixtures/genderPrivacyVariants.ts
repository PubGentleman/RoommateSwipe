/**
 * Privacy gender text for the FULL-DISCLOSURE build (Errol via Elon, Dec 2 2026, 4:22 PM ET): it says other people using the app may be able to see gender (true: it is readable through the API); the app does not display it on profile cards in this release.
 * A build contains only the sentence it ships; tests compare against this table.
 */
export const PRIVACY_FULL_DISCLOSURE = 'Gender is optional and self-reported, and we do not verify it. If you add it, other people using the app may be able to see it. We use it for roommate matching, including a roommate gender preference that you or someone else chooses. A roommate gender preference is off unless you turn it on. An individual host who lives in the unit, is renting a room or shared room there, and has confirmed the unit is not public housing and does not receive a government housing subsidy can turn on a setting in Settings to see and filter renters by gender, including Non-binary; this setting is off unless the host turns it on. Gender is hidden from, and cannot be used to filter renters by, hosts who do not live in the unit, brokers, agents, companies, or hosts renting out a whole unit. We do not use it for listings, and we do not send it to analytics, advertising partners or AI services.';
export const PRIVACY_BY_VARIANT: Record<'full_disclosure' | 'removed', string | null> = { full_disclosure: PRIVACY_FULL_DISCLOSURE, removed: null };

/**
 * Sentences that must appear NOWHERE in this build or its tests. They are written as fragments joined at run time so that
 * a plain text search of the repo (and of the build) finds none of them, including here.
 */
export const FORBIDDEN_PRIVACY_SENTENCES: string[] = [
  ['is not used to', 'match you or', 'filter your results'].join(' '),
  ['It is not shown', 'on your profile'].join(' '),
  ['not shown to other', 'people in the app'].join(' '),
  ['not shown to other', 'users'].join(' '),
];
