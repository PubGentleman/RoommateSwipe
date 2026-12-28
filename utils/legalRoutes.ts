/**
 * Platform-aware legal route targets for React Navigation linking & in-app navigation.
 * Keeps web URLs (/privacy, /terms, /fair-housing) mapped to web legal pages while ensuring
 * native deep links (rhome://privacy, rhome://terms, rhome://fair-housing) open native screens
 * whether signed out or signed in.
 */
export const LEGAL_ROUTE_PATHS = {
  privacy: 'privacy',
  terms: 'terms',
  fairHousing: 'fair-housing',
} as const;

export function getLegalLinkingScreens(platformOs: string): Record<string, string> {
  if (platformOs === 'web') {
    return {
      WebPrivacyPolicy: LEGAL_ROUTE_PATHS.privacy,
      WebTermsOfService: LEGAL_ROUTE_PATHS.terms,
      // Dec 27 2026 (Errol): standalone Fair Housing Disclaimer page on web.
      WebFairHousing: LEGAL_ROUTE_PATHS.fairHousing,
    };
  }
  return {
    PrivacyPolicy: LEGAL_ROUTE_PATHS.privacy,
    TermsOfService: LEGAL_ROUTE_PATHS.terms,
    FairHousing: LEGAL_ROUTE_PATHS.fairHousing,
  };
}

export function getLegalPathAliases(platformOs: string): Record<string, string> {
  const base: Record<string, string> = {
    '/privacy-policy': '/privacy',
    '/terms-of-service': '/terms',
    '/tos': '/terms',
  };
  if (platformOs === 'web') {
    // Dec 27 2026 (Errol): /fair-housing is a standalone page on web (no redirect to /terms).
    base['/fairhousing'] = '/fair-housing';
  }
  return base;
}

export function legalRouteName(doc: 'privacy' | 'terms' | 'fairHousing', platformOs: string): string {
  if (platformOs === 'web') {
    if (doc === 'privacy') return 'WebPrivacyPolicy';
    if (doc === 'fairHousing') return 'WebFairHousing';
    return 'WebTermsOfService';
  }
  if (doc === 'privacy') return 'PrivacyPolicy';
  if (doc === 'terms') return 'TermsOfService';
  return 'FairHousing';
}
