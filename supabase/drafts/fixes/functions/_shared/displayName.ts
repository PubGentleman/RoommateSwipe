/**
 * Names of people in outbound text (push, in-app notices, e-mail, AI prompts). Elon's decisions, Dec 2 2026: individuals show "First L.", businesses show the
 * business name, nobody sends a last name or full name to another person. Same rule as src utils/displayName.ts and SQL compute_display_name (drafts 16, 21).
 * Edge Functions run with the service role (they CAN read users.full_name even after draft 24); this helper is how they must NOT use it.
 */
export interface NameRow {
  display_name?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  full_name?: string | null;
  host_type?: string | null;
  company_name?: string | null;
}

const clean = (v?: string | null): string => (v ?? '').replace(/\s+/g, ' ').trim();

export function computeDisplayName(first?: string | null, last?: string | null, full?: string | null, hostType?: string | null, company?: string | null): string {
  const companyClean = clean(company);
  if (hostType === 'company' && companyClean) return companyClean;
  const fullClean = clean(full);
  const f = clean(first) || fullClean.split(' ')[0] || '';
  const l = clean(last) || (fullClean.includes(' ') ? fullClean.slice(fullClean.lastIndexOf(' ') + 1) : '');
  if (!f) return '';
  const initial = Array.from(l)[0];
  return initial ? `${f} ${initial.toUpperCase()}.` : f;
}

/** "First L." (or the business name) for another person. */
export function displayNameOf(row: NameRow | null | undefined, fallback = 'Someone'): string {
  if (!row) return fallback;
  if (row.host_type === 'company' && clean(row.company_name)) return clean(row.company_name);
  return clean(row.display_name) || computeDisplayName(row.first_name, row.last_name, row.full_name, row.host_type, row.company_name) || fallback;
}

/** First name only (for short push text and for lists of several people). Business accounts keep the business name. */
export function firstNameOf(row: NameRow | null | undefined, fallback = 'Someone'): string {
  if (!row) return fallback;
  if (row.host_type === 'company' && clean(row.company_name)) return clean(row.company_name);
  return clean(row.first_name) || clean(row.display_name).split(' ')[0] || clean(row.full_name).split(' ')[0] || fallback;
}

/** The columns an Edge Function should select to build a name (never full_name / last_name). */
export const NAME_COLUMNS = 'display_name, first_name, host_type, company_name';
