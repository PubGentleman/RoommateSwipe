/**
 * Group search, filters and the web swipe deck (Errol, Dec 7 2026: "group swiping on the web", "group search and filters").
 * Pure helpers over the list_open_groups rows (id, name, city, state, budget_min, budget_max, move_in_date, max_members,
 * member_count, is_member). No member ids or descriptions are ever needed here.
 */
export type OpenGroupRow = {
  id: string;
  name: string;
  city?: string | null;
  state?: string | null;
  budget_min?: number | null;
  budget_max?: number | null;
  move_in_date?: string | null;
  max_members?: number | null;
  member_count?: number | null;
  is_member?: boolean | null;
};

export type GroupFilters = {
  q: string;               // name or area text
  area: string;            // '' = any; matched against city (boroughs are stored as the city, e.g. "Brooklyn")
  maxBudget: number | null; // my max monthly budget: group's budget_min must be <= this
  minBudget: number | null; // my min monthly budget: group's budget_max must be >= this
  moveInBy: string | null;  // YYYY-MM-DD: group move-in on or before (groups with no date count as flexible and pass)
  size: number | null;      // total group size (max_members), exact
  minOpenSpots: number;     // at least this many open spots (1 = not full)
};

export const DEFAULT_GROUP_FILTERS: GroupFilters = {
  q: '', area: '', maxBudget: null, minBudget: null, moveInBy: null, size: null, minOpenSpots: 1,
};

export const NYC_BOROUGHS = ['Manhattan', 'Brooklyn', 'Queens', 'Bronx', 'Staten Island'] as const;

export function openSpots(g: OpenGroupRow): number {
  return Math.max(0, (g.max_members || 4) - (g.member_count ?? 0));
}

function norm(v: unknown): string {
  return String(v ?? '').trim().toLowerCase();
}

/** Areas to offer in the filter: the five boroughs first, then any other city present in the results. */
export function areaOptions(rows: OpenGroupRow[]): string[] {
  const seen = new Set<string>(NYC_BOROUGHS.map((b) => b.toLowerCase()));
  const extra: string[] = [];
  for (const r of rows) {
    const c = String(r.city ?? '').trim();
    if (c && !seen.has(c.toLowerCase())) { seen.add(c.toLowerCase()); extra.push(c); }
  }
  extra.sort((a, b) => a.localeCompare(b));
  return [...NYC_BOROUGHS, ...extra];
}

export function sizeOptions(rows: OpenGroupRow[]): number[] {
  const s = new Set<number>([2, 3, 4]);
  for (const r of rows) if (r.max_members) s.add(r.max_members);
  return [...s].sort((a, b) => a - b);
}

export function matchesFilters(g: OpenGroupRow, f: GroupFilters): boolean {
  if (g.is_member) return false;
  if (openSpots(g) < Math.max(0, f.minOpenSpots || 0)) return false;
  const q = norm(f.q);
  if (q && ![g.name, g.city, g.state].map(norm).join(' ').includes(q)) return false;
  if (f.area && norm(g.city) !== norm(f.area)) return false;
  if (f.maxBudget != null && g.budget_min != null && Number(g.budget_min) > f.maxBudget) return false;
  if (f.minBudget != null && g.budget_max != null && Number(g.budget_max) < f.minBudget) return false;
  if (f.moveInBy && g.move_in_date && String(g.move_in_date).slice(0, 10) > f.moveInBy) return false;
  if (f.size != null && (g.max_members || 4) !== f.size) return false;
  return true;
}

export function filterGroups(rows: OpenGroupRow[], f: GroupFilters): OpenGroupRow[] {
  return rows.filter((g) => matchesFilters(g, f));
}

export function activeFilterCount(f: GroupFilters): number {
  let n = 0;
  if (norm(f.q)) n++;
  if (f.area) n++;
  if (f.maxBudget != null) n++;
  if (f.minBudget != null) n++;
  if (f.moveInBy) n++;
  if (f.size != null) n++;
  if ((f.minOpenSpots || 0) > 1) n++;
  return n;
}

/** Parses a "$1,500" / "1500" box into a number or null. */
export function parseMoney(v: string): number | null {
  const n = Number(String(v || '').replace(/[^0-9.]/g, ''));
  return v && Number.isFinite(n) && n > 0 ? Math.round(n) : null;
}

/** Accepts YYYY-MM-DD only (the web date input value). */
export function parseDateInput(v: string): string | null {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(v || '').trim()) ? String(v).trim() : null;
}

/* ---- swipe deck (same rules as the native screens/renter/GroupsScreen.tsx deck, minus its bugs) ---- */

/**
 * Cards to show: open groups I am not in, not full (the native deck showed full groups, which could never be joined),
 * not already liked (server likes), and not skipped in this browser session.
 */
export function buildDeck(rows: OpenGroupRow[], likedIds: Set<string>, skippedIds: Set<string>, f: GroupFilters = DEFAULT_GROUP_FILTERS): OpenGroupRow[] {
  return filterGroups(rows, f).filter((g) => !likedIds.has(g.id) && !skippedIds.has(g.id));
}

export type SwipeAction = 'like' | 'skip';
export type LastSwipe = { group: OpenGroupRow; action: SwipeAction } | null;
