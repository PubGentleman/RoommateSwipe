/**
 * listings.lease_term (Dec 14 2026).
 * Live constraint listings_lease_term_check:
 *   lease_term = ANY (ARRAY['month_to_month','6_months','12_months','24_months'])  (NULL allowed, default '12_months')
 * The web wizard used a free-text input whose default was "12 months", which the database rejected (23514).
 * Options and labels match the phone wizard's Lease Term chips.
 */
export type LeaseTerm = 'month_to_month' | '6_months' | '12_months' | '24_months';

export const LEASE_TERM_OPTIONS: ReadonlyArray<{ label: string; value: LeaseTerm }> = [
  { label: 'Month-to-Month', value: 'month_to_month' },
  { label: '6 Months', value: '6_months' },
  { label: '12 Months', value: '12_months' },
  { label: '24 Months', value: '24_months' },
];

export const DEFAULT_LEASE_TERM: LeaseTerm = '12_months';

export function isLeaseTerm(v: unknown): v is LeaseTerm {
  return typeof v === 'string' && LEASE_TERM_OPTIONS.some((o) => o.value === v);
}

/**
 * Map a stored or typed lease term (including legacy free text like "12 months", "12", "12-month",
 * "1 year", "month to month") to an allowed value. Returns null when it can't be mapped.
 */
export function normalizeLeaseTerm(raw: unknown): LeaseTerm | null {
  if (raw == null) return null;
  const s = String(raw).trim().toLowerCase();
  if (!s) return null;
  if (isLeaseTerm(s)) return s;
  const t = s.replace(/[_\-]+/g, ' ').replace(/\s+/g, ' ');
  if (/month\s*(to|2)\s*month|\bm2m\b|^monthly$|rolling|no minimum/.test(t)) return 'month_to_month';
  const years = t.match(/(\d+(?:\.\d+)?)\s*(?:year|yr)/);
  if (years) {
    const m = Math.round(parseFloat(years[1]) * 12);
    if (m === 6) return '6_months';
    if (m === 12) return '12_months';
    if (m === 24) return '24_months';
    return null;
  }
  if (/^(a|one)\s*year$/.test(t)) return '12_months';
  if (/^(two)\s*years$/.test(t)) return '24_months';
  const months = t.match(/(\d+)/);
  if (months) {
    const n = parseInt(months[1], 10);
    if (n === 6) return '6_months';
    if (n === 12) return '12_months';
    if (n === 24) return '24_months';
  }
  return null;
}

/** Value to save: mapped value, or the default when empty/unmappable (never an invalid value). */
export function leaseTermForSave(raw: unknown): LeaseTerm {
  return normalizeLeaseTerm(raw) ?? DEFAULT_LEASE_TERM;
}

export function leaseTermLabel(raw: unknown): string {
  const v = normalizeLeaseTerm(raw);
  return LEASE_TERM_OPTIONS.find((o) => o.value === v)?.label ?? '';
}

/**
 * Friendly message for a database error, so raw Postgres text (e.g. check constraint 23514) never
 * reaches the host. Returns null when the error isn't one we translate.
 */
export function friendlyListingSaveError(e: any): string | null {
  const code = String(e?.code ?? '');
  const msg = String(e?.message ?? '');
  // Per-state listing terms (draft 197): the server refused to publish until the host accepts that state's terms.
  if (code === 'P1970' || /state_terms_required/.test(msg)) return 'Please agree to the listing terms for this state before publishing. Try publishing again to see them.';
  // fixes-1215b: the NYC-only address guard (listings_nyc_guard) already words its error for people.
  if (/NYC-only/i.test(msg)) return msg;
  if (code === '23514' || /violates check constraint/i.test(msg)) {
    if (/lease_term/i.test(msg)) return 'Please choose a lease term: Month-to-Month, 6 Months, 12 Months or 24 Months.';
    if (/pet_policy/i.test(msg)) return 'Please choose a pet policy from the list.';
    if (/parking_type/i.test(msg)) return 'Please choose a parking option from the list.';
    if (/home_pet_kinds/i.test(msg)) return 'Please choose the pets in the home from the list (dog, cat or other).';
    if (/listing_type|room_type/i.test(msg)) return 'Please choose a room type from the list.';
    return 'One of the listing details is not an accepted value. Please review your choices and try again.';
  }
  if (code === '23502' || /violates not-null constraint/i.test(msg)) return 'A required listing detail is missing. Please review the steps and try again.';
  if (code === '22007' || code === '22008' || /invalid input syntax for type date/i.test(msg)) return 'Please check the available date.';
  return null;
}
