/**
 * Names of OTHER people. Other renters, hosts and groups see "First L." only, never a last name or full name.
 * The database keeps users.display_name in sync (draft 16_display_name.sql); this file has the same rule so a row that has no
 * display_name yet (older cached rows, mapped objects, mock-free tests) still renders safely.
 * Your OWN name keeps using full_name / firstName / lastName as before.
 */
export interface NameRow {
  display_name?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  full_name?: string | null;
}

const clean = (v?: string | null): string => (v ?? '').replace(/\s+/g, ' ').trim();

/** Same algorithm as public.compute_display_name(first, last, full) in draft 16. Returns '' when nothing is known. */
export function computeDisplayName(first?: string | null, last?: string | null, full?: string | null): string {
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
  const stored = clean(row.display_name);
  return stored || computeDisplayName(row.first_name, row.last_name, row.full_name) || fallback;
}

/** Initials from a display name ("Jane D." -> "JD"). */
export function displayInitials(name?: string | null): string {
  const parts = clean(name).replace(/\./g, '').split(' ').filter(Boolean);
  if (parts.length === 0) return '?';
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}
