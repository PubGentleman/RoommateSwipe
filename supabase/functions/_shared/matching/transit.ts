/**
 * Transit similarity for roommate matching (runtime-agnostic: no React Native, no Deno globals).
 * Only subway line letters/numbers are compared (e.g. "L", "G", "7"). Nothing here reads a commute
 * destination: those never leave the owner's own row (see commute.ts for the area-overlap helper).
 */

/** Lines that share a trunk or run together through most of Manhattan. */
export const TRUNK_GROUPS: string[][] = [
  ['A', 'C', 'E'],
  ['B', 'D', 'F', 'M'],
  ['N', 'Q', 'R', 'W'],
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['J', 'Z'],
  ['7'],
  ['G'],
  ['L'],
  ['S'],
];

const VALID = new Set(TRUNK_GROUPS.flat().concat(['PATH', 'LIRR', 'MNR']));

/** Clean a list of lines: upper-case, trim, unique, known lines only. */
export function normTrains(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const t of raw) {
    if (typeof t !== 'string') continue;
    const u = t.trim().toUpperCase().replace(/\s+TRAIN$/, '');
    if (VALID.has(u) && !out.includes(u)) out.push(u);
  }
  return out;
}

const trunkOf = (line: string) => TRUNK_GROUPS.findIndex((g) => g.includes(line));

function joinLines(xs: string[]): string {
  if (xs.length <= 1) return xs[0] ?? '';
  return `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`;
}

export interface TransitSim { s: number | null; detail?: string; shared?: string[] }

/**
 * Similarity of two riders' preferred lines.
 * 2+ shared lines 1.0, 1 shared 0.85, same trunk (e.g. A vs C) 0.5, nothing in common 0.4 (different lines is a difference, not a conflict: the commute-area part carries the real fit).
 * Null (does not count) unless BOTH have set at least one line.
 */
export function trainsSim(a?: string[], b?: string[]): TransitSim {
  const x = normTrains(a), y = normTrains(b);
  if (!x.length || !y.length) return { s: null };
  const shared = x.filter((l) => y.includes(l));
  if (shared.length >= 2) return { s: 1, detail: `Both ride the ${joinLines(shared.slice(0, 3))}`, shared };
  if (shared.length === 1) return { s: 0.85, detail: `Both ride the ${shared[0]}`, shared };
  const sameTrunk = x.some((l) => y.some((m) => trunkOf(l) >= 0 && trunkOf(l) === trunkOf(m)));
  if (sameTrunk) return { s: 0.5, detail: 'You ride lines that run together' };
  return { s: 0.4, detail: 'You ride different train lines' };
}

/** Warning shown (as the single "concern") when two people have no commute area in common. */
export const NO_COMMUTE_OVERLAP_WARNING = 'It may be hard to find a place that works for both commutes.';

/**
 * Commute-area similarity: the stations that work for BOTH people (each person's own set = stations from which their private work location is
 * within their max commute). Only counts when both people set a work location and a max commute.
 *
 *   shared = |A ∩ B|,  r = shared / min(|A|, |B|)      (how much of the smaller area is also the other person's)
 *   s = min(1, r / 0.5) * min(1, shared / 8)            (half of the smaller area in common is "full"; fewer than 8 shared stations scales it down)
 *   any overlap at all floors at 0.1; no overlap is 0.05 and carries the soft warning.
 *
 * The reason text names at most two neighborhoods that work for both ("Astoria and Long Island City work for both of your commutes"). It never names
 * or hints at either person's work location.
 */
export function commuteAreaSim(
  a: { commuteArea?: number[]; commutePair?: { own: number; their: number; shared: number[] } },
  b: { commuteArea?: number[]; commutePair?: { own: number; their: number; shared: number[] } },
  names?: (stations: number[], max: number) => string[],
): TransitSim {
  let own = 0, their = 0, shared: number[] = [];
  if (a.commuteArea?.length && b.commuteArea?.length) {
    const sb = new Set(b.commuteArea);
    own = a.commuteArea.length; their = b.commuteArea.length;
    shared = a.commuteArea.filter((x) => sb.has(x));
  } else {
    const pair = b.commutePair ?? a.commutePair;
    if (!pair || !pair.own || !pair.their) return { s: null };
    own = pair.own; their = pair.their; shared = pair.shared;
  }
  if (!shared.length) return { s: 0.05, detail: NO_COMMUTE_OVERLAP_WARNING };
  const r = shared.length / Math.min(own, their);
  const s = Math.max(0.1, Math.min(1, r / 0.5) * Math.min(1, shared.length / 8));
  const list = names ? names(shared, 2) : [];
  const detail = list.length >= 2 ? `${list[0]} and ${list[1]} work for both of your commutes`
    : list.length === 1 ? `${list[0]} works for both of your commutes`
    : 'You have areas that work for both of your commutes';
  return { s, detail };
}
