/**
 * Privacy gender text (updated Dec 29, 2026 per Legal's shared-living gender preference spec).
 */
export const PRIVACY_FULL_DISCLOSURE = 'Gender is optional and self-reported, and we do not verify it. If you add it, other people using the app may be able to see it. We use it for roommate matching, including roommate gender preferences, and for rooms in a home where the host lives and chooses a shared home preference. We do not use it for any other listings, and we do not send it to analytics, advertising partners or AI services.';
export const PRIVACY_BY_VARIANT: Record<'full_disclosure' | 'removed', string | null> = { full_disclosure: PRIVACY_FULL_DISCLOSURE, removed: null };

/**
 * Sentences that must appear NOWHERE in this build or its tests.
 */
export const FORBIDDEN_PRIVACY_SENTENCES: string[] = [
  ['is not used to', 'match you or', 'filter your results'].join(' '),
  ['It is not shown', 'on your profile'].join(' '),
  ['not shown to other', 'people in the app'].join(' '),
  ['not shown to other', 'users'].join(' '),
];
