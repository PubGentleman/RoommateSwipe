/**
 * Names of OTHER people. Other renters, hosts and groups see "First L." only, never a last name or full name.
 * The database keeps users.display_name in sync (draft 16_display_name.sql); this file has the same rule so a row that has no
 * display_name yet (older cached rows, mapped objects, mock-free tests) still renders safely.
 * Your OWN name keeps using full_name / firstName / lastName as before (read through the get_my_user RPC; draft 24 revokes the columns for everyone else).
 * Businesses (Elon, Dec 2 2026): a host with host_type 'company' and a company_name shows the BUSINESS name; individual hosts and agents show "First L." (draft 21).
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

/** Same algorithm as public.compute_display_name(first, last, full) in draft 16. Returns '' when nothing is known. */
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

/** "First L." for someone else. Prefers the stored display_name, then computes it. Falls back to `fallback` (default 'Member'). */
export function displayNameOf(row: NameRow | Record<string, any> | null | undefined, fallback = 'Member'): string {
  if (!row) return fallback;
  if (row.host_type === 'company' && clean(row.company_name)) return clean(row.company_name);   // business accounts show the business name even before draft 21 is applied
  const stored = clean(row.display_name);
  return stored || computeDisplayName(row.first_name, row.last_name, row.full_name, row.host_type, row.company_name) || fallback;
}

/** Initials from a display name ("Jane D." -> "JD"). */
export function displayInitials(name?: string | null): string {
  return safeInitials(name);
}

/** First and last name of the SIGNED-IN user for their own heading (own name only; never use for other people). */
export function ownNameParts(user: { firstName?: string | null; lastName?: string | null; name?: string | null; email?: string | null; profileData?: any } | null | undefined): { first: string; last: string } {
  const pd = user?.profileData || {};
  const first = clean(user?.firstName) || clean(pd.first_name) || clean(user?.name).split(' ')[0] || clean(user?.email).split('@')[0] || '';
  const last = clean(user?.lastName) || clean(pd.last_name) || (clean(user?.name).includes(' ') ? clean(user?.name).split(' ').slice(1).join(' ') : '');
  return { first, last };
}

/**
 * Words of a name that start with a letter or digit, so a leading "[TEST]" tag or bracket never becomes the name or initials
 * ("[TEST] Bot Designer Renter" -> ["Bot", "Designer", "Renter"]).
 */
export function nameWords(name?: string | null): string[] {
  const raw = clean(name);
  const hadTag = /^[\[(<{]/.test(raw);
  const words = raw.replace(/[\[\](){}<>"'`]/g, ' ').split(/\s+/)
    .map((w) => w.replace(/^[^\p{L}\p{N}]+/u, '').replace(/[^\p{L}\p{N}.]+$/u, ''))
    .filter((w) => /[\p{L}\p{N}]/u.test(w));
  // Drop an all-caps tag word like TEST / QA when more words follow.
  return hadTag && words.length > 1 && /^(TEST|QA|DEMO)$/i.test(words[0]) ? words.slice(1) : words;
}

/** First name for greetings and card labels, skipping leading tags such as "[TEST]". */
export function firstNameOf(name?: string | null, fallback = ''): string {
  return nameWords(name)[0] || fallback;
}

/** Dedupe neighborhood/city list (case-insensitive) so profiles never render trailing redundant ", New York". */
export function formatProfileLocation(
  neighborhoods: readonly (string | null | undefined)[] | null | undefined,
  neighborhood?: string | null,
  city?: string | null,
): string {
  const rawParts: string[] = [];
  if (Array.isArray(neighborhoods) && neighborhoods.length > 0) {
    for (const h of neighborhoods) {
      if (typeof h === 'string' && h.trim()) rawParts.push(h.trim());
    }
  } else if (typeof neighborhood === 'string' && neighborhood.trim()) {
    rawParts.push(neighborhood.trim());
  }
  const cityClean = typeof city === 'string' ? city.trim() : '';
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of rawParts) {
    const key = part.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(part);
    }
  }
  if (cityClean) {
    const cityKey = cityClean.toLowerCase();
    const alreadyCovered = out.some((p) => {
      const pk = p.toLowerCase();
      return pk === cityKey || pk.includes(`, ${cityKey}`);
    });
    if (!alreadyCovered) out.push(cityClean);
  }
  return out.join(', ');
}

/** Initials that ignore leading brackets/tags: "[TEST] Bot Designer" -> "BD". */
export function safeInitials(name?: string | null): string {
  const parts = nameWords(name).map((w) => w.replace(/\./g, '')).filter(Boolean);
  if (!parts.length) return '?';
  const a = Array.from(parts[0])[0] || '';
  const b = parts.length > 1 ? (Array.from(parts[parts.length - 1])[0] || '') : '';
  return (a + b).toUpperCase() || '?';
}

/**
 * qa12: end a sentence that finishes with a name. Names like "[TEST] Brainstorm R." already end in a period, so appending
 * "." produced "You liked [TEST] Brainstorm R..". Collapses the duplicate and keeps ! / ? as they are.
 */
export function endSentence(text: string | null | undefined): string {
  const t = String(text ?? '').trimEnd();
  if (!t) return '';
  const collapsed = t.replace(/\.{2,}$/, '.');
  return /[.!?]$/.test(collapsed) ? collapsed : collapsed + '.';
}

/**
 * The signed-in user's own name for their Profile heading.
 * Order: first_name + last_name, then full_name (user.name), then a neutral fallback. Never shows the raw email prefix
 * that sign-up stores as a placeholder name, and drops underscore / dash filler left in a stored name.
 */
export function ownProfileDisplayName(
  user: { firstName?: string | null; lastName?: string | null; name?: string | null; email?: string | null } | null | undefined,
  fallback = 'Your Name',
): string {
  if (!user) return fallback;
  const stripFiller = (v?: string | null) =>
    clean(v)
      .split(' ')
      .map((w) => w.replace(/[_\u2012-\u2015]{2,}.*$/u, ''))
      .filter((w) => w && !/^[\p{Pd}_]+$/u.test(w))
      .join(' ')
      .trim();
  const emailLocal = clean(user.email).split('@')[0].toLowerCase();
  const isEmailSlug = (v: string) => !!emailLocal && v.toLowerCase() === emailLocal;
  const parts = [stripFiller(user.firstName), stripFiller(user.lastName)].filter(Boolean).join(' ');
  if (parts && !isEmailSlug(parts)) return parts;
  const full = stripFiller(user.name);
  if (full && !isEmailSlug(full)) return full;
  return fallback;
}
