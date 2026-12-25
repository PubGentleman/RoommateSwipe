/**
 * Per-state host listing Terms & Disclosures (Errol, Dec 24 2026).
 * Data-driven: add a state entry here AND a matching active row in public.state_listing_terms_requirements
 * (draft 197) and hosts publishing a listing in that state are asked to agree first.
 * The state always comes from the listing's own state field, never from the device or browser location.
 */

export interface StateListingTerms {
  stateCode: string;
  stateName: string;
  /** Bump when this state's listing terms change in a way hosts must accept again. Must match the DB requirement row. */
  version: string;
  title: string;
  bullets: string[];
  checkboxLabel: string;
  termsPath: '/terms';
}

const US_STATES: Record<string, string> = {
  AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado', CT: 'Connecticut',
  DE: 'Delaware', DC: 'District of Columbia', FL: 'Florida', GA: 'Georgia', HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois',
  IN: 'Indiana', IA: 'Iowa', KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine', MD: 'Maryland',
  MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota', MS: 'Mississippi', MO: 'Missouri', MT: 'Montana',
  NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey', NM: 'New Mexico', NY: 'New York',
  NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon', PA: 'Pennsylvania',
  RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas', UT: 'Utah',
  VT: 'Vermont', VA: 'Virginia', WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming', PR: 'Puerto Rico',
};

const NAME_TO_CODE: Record<string, string> = Object.fromEntries(
  Object.entries(US_STATES).map(([code, name]) => [name.toUpperCase(), code]),
);

/** 'NY', 'ny', ' New York ' -> 'NY'. Unknown, empty, or 'TBD' -> null. */
export function normalizeStateCode(stateRaw: string | null | undefined): string | null {
  const s = String(stateRaw ?? '').trim().replace(/\s+/g, ' ').toUpperCase();
  if (!s) return null;
  if (s.length === 2 && US_STATES[s]) return s;
  return NAME_TO_CODE[s] ?? null;
}

export function stateNameForCode(code: string): string {
  return US_STATES[code] ?? code;
}

/** Beta: New York only. Wording follows the web Terms of Service and Fair Housing Disclaimer (Dec 24 2026). */
export const STATE_LISTING_TERMS: Record<string, StateListingTerms> = {
  NY: {
    stateCode: 'NY',
    stateName: 'New York',
    version: '2026-12-24',
    title: 'New York listing terms and disclosures',
    bullets: [
      'Rhome is a technology platform, not a real estate broker. Rhome does not rent apartments, collect rent, placement fees or broker fees, or negotiate, sign or manage leases.',
      "Under New York law, a security deposit cannot be more than one month's rent. You are responsible for setting deposits and other listing terms that comply with the law.",
      'Your listings, criteria and messages must follow the federal Fair Housing Act, the New York State Human Rights Law and the New York City Human Rights Law, including protection for lawful source of income such as housing vouchers.',
      'Where the law allows narrow shared-living exceptions, they apply only to the extent allowed by law, and never to brokers, agents, companies or whole-unit rentals.',
      'You are responsible for posting accurate, lawful listings.',
    ],
    checkboxLabel: 'I have read and agree to the New York listing terms and disclosures.',
    termsPath: '/terms',
  },
};

/** The state terms a listing in this state must accept, or null when the state has no state-specific terms. */
export function getStateListingTerms(
  stateRaw: string | null | undefined,
  registry: Record<string, StateListingTerms> = STATE_LISTING_TERMS,
): StateListingTerms | null {
  const code = normalizeStateCode(stateRaw);
  if (!code) return null;
  const entry = registry[code];
  if (!entry || entry.stateCode !== code) return null;
  return entry;
}

export interface StateTermsAcceptance {
  state_code: string;
  terms_version: string;
  accepted_at?: string | null;
}

/** True when the acceptances include this state's terms at the current required version. */
export function hasAcceptedStateTerms(
  acceptances: readonly StateTermsAcceptance[] | null | undefined,
  stateRaw: string | null | undefined,
  registry: Record<string, StateListingTerms> = STATE_LISTING_TERMS,
): boolean {
  const terms = getStateListingTerms(stateRaw, registry);
  if (!terms) return true; // nothing required for this state
  return (acceptances ?? []).some(
    (a) => normalizeStateCode(a.state_code) === terms.stateCode && a.terms_version === terms.version,
  );
}
