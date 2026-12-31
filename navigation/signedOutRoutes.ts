/**
 * Which web routes a signed-out visitor may see.
 * PUBLIC routes render their own page. Every other linkable route renders the signed-out gate instead of the signed-in app shell
 * (before this fix /explore, /roommates, /plans ... opened the member app for logged-out visitors).
 */
export const SIGNED_OUT_PUBLIC_ROUTES = [
  'WebHome', 'WebHowItWorks', 'WebPricing', 'WebAbout', 'WebDownload', 'WebFAQ', 'WebContact',
  'WebPrivacyPolicy', 'WebTermsOfService', 'WebFairHousing', 'WebSignUp',
  // City area guide (/boroughs and /boroughs/<slug>), public marketing pages.
  'WebCityAreas', 'WebCityArea',
  // password reset + invite links must work before sign-in
  'WebForgotPassword', 'WebNewPassword', 'WebResetEmailSent', 'WebAcceptGroupInvite', 'WebVerificationPending',
  // shared listing link keeps working signed out (listings are publicly readable by RLS)
  'WebListingDetail',
  // Option H1 browse-before-signup (Dec 27 2026): signed-out visitors can browse the read-only Discover feed
  // (/discover and /discover?q=<neighborhood>) from the marketing hero. High-intent actions prompt sign-up.
  'WebDiscover',
  // referral links must open their landing page before sign-in (bugfix-batch-1222)
  'WebReferralInvite',
  // CTO-245: offer links /offer/:code show the gift before sign-in
  'WebOfferLink',
  // CTO-245: offer links /offer/:code show the gift before sign-in
  'WebOfferLink',
  // qa12: team invite links (/team/join/:id, and /join-team/:id aliased to it on web) show the invite + sign-in prompt signed out
  'WebJoinTeam',
] as const;

export const isSignedOutPublicRoute = (name: string): boolean =>
  (SIGNED_OUT_PUBLIC_ROUTES as readonly string[]).includes(name);
