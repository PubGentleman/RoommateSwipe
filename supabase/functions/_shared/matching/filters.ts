/**
 * Layer 1 — hard filters. Dealbreakers (mutual) + the user's own explicit
 * budget / area / move-in filters. Unknown candidate data never excludes
 * anyone (it lowers confidence instead). Protected traits are never filters
 * here; the only gender rule is the opt-in in deck.ts / housingRules.ts.
 */
import type { MatchProfile } from './profile.ts';
import { findDealbreaker } from './dealbreakers.ts';

export interface DeckFilters {
  budgetMin?: number;
  budgetMax?: number;
  /** Empty or undefined ⇒ any area. */
  neighborhoods?: string[];
  city?: string;
  /** Target move-in date and allowed window (days either side). */
  moveInDate?: string;
  moveInWindowDays?: number;
}

const day = 86400000;
function parse(s?: string): number | null {
  if (!s) return null;
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
  const t = m ? new Date(Number(m[3]), Number(m[1]) - 1, Number(m[2])).getTime() : new Date(s).getTime();
  return Number.isNaN(t) ? null : t;
}

export type HardFilterReason = 'dealbreaker' | 'budget' | 'area' | 'move_in';

export function hardFilterReason(viewer: MatchProfile, c: MatchProfile, f: DeckFilters = {}): HardFilterReason | null {
  if (findDealbreaker(viewer, c)) return 'dealbreaker';
  if (c.budget !== undefined) {
    if (f.budgetMin !== undefined && c.budget < f.budgetMin) return 'budget';
    if (f.budgetMax !== undefined && c.budget > f.budgetMax) return 'budget';
  }
  if (f.neighborhoods && f.neighborhoods.length && c.neighborhoods.length) {
    const want = new Set(f.neighborhoods.map((n) => n.toLowerCase()));
    if (!c.neighborhoods.some((n) => want.has(n.toLowerCase()))) return 'area';
  } else if (f.city && c.city && f.city.toLowerCase() !== c.city.toLowerCase()) {
    return 'area';
  }
  const target = parse(f.moveInDate);
  const cand = parse(c.moveIn);
  if (target !== null && cand !== null && f.moveInWindowDays !== undefined) {
    if (Math.abs(cand - target) > f.moveInWindowDays * day) return 'move_in';
  }
  return null;
}

export function passesHardFilters(viewer: MatchProfile, c: MatchProfile, f?: DeckFilters): boolean {
  return hardFilterReason(viewer, c, f) === null;
}

/**
 * "Widen filters" for the empty deck: budget ±15%, drop the area to the whole
 * city, move-in window +30 days. Returns the new filters and what changed.
 */
export function widenFilters(f: DeckFilters): { filters: DeckFilters; changes: string[] } {
  const out: DeckFilters = { ...f };
  const changes: string[] = [];
  if (f.budgetMin !== undefined) { out.budgetMin = Math.floor(f.budgetMin * 0.85); changes.push('budget'); }
  if (f.budgetMax !== undefined) { out.budgetMax = Math.ceil(f.budgetMax * 1.15); if (!changes.includes('budget')) changes.push('budget'); }
  if (f.neighborhoods && f.neighborhoods.length) { out.neighborhoods = []; changes.push('area'); }
  if (f.moveInWindowDays !== undefined) { out.moveInWindowDays = f.moveInWindowDays + 30; changes.push('move_in'); }
  return { filters: out, changes };
}
