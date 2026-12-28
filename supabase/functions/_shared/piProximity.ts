/**
 * Pi proximity guardrail (Dec 27 2026, Errol). Shared by pi-live-qa and the app.
 * Whenever Pi says where a place is (parks, groceries, restaurants, transit, landmarks):
 *   - 15 min walk or less: walking minutes ("5 min walk").
 *   - over 15 min walk: driving or transit time ("about 5 min by car", "10 min by subway").
 * Never raw feet or meters, and never a long walk time.
 */

export const PI_WALK_LIMIT_MIN = 15;
/** ~80 m per minute (about 3 mph). */
export const PI_WALK_METERS_PER_MIN = 80;

export const PI_PROXIMITY_RULE =
  'Whenever you say where a place is (parks, groceries, restaurants, transit stops, landmarks), give a travel time in minutes. ' +
  'If it is a 15 minute walk or less, say the walking time like "5 min walk". ' +
  'If it is more than a 15 minute walk, give driving or transit time instead, like "about 5 min by car" or "10 min by subway". ' +
  'Never state distances in feet, meters, miles or kilometers, and never quote a walk longer than 15 minutes.';

export type PiRideMode = 'car' | 'subway' | 'bus';

export function piWalkMinutes(meters: number): number {
  return Math.max(1, Math.round(Math.max(0, meters) / PI_WALK_METERS_PER_MIN));
}

/** Estimated ride time for a trip that would take walkMin minutes on foot. */
export function piRideMinutes(walkMin: number, mode: PiRideMode): number {
  if (mode === 'car') return Math.max(3, Math.round(walkMin * 0.3));
  if (mode === 'bus') return Math.max(5, Math.round(4 + walkMin * 0.3));
  return Math.max(5, Math.round(4 + walkMin * 0.25));
}

/** Formats a proximity from its walking time. */
export function piProximityFromWalk(walkMin: number, mode?: PiRideMode): string {
  const m = Math.max(1, Math.round(walkMin));
  if (m <= PI_WALK_LIMIT_MIN) return `${m} min walk`;
  const ride: PiRideMode = mode ?? (m > 30 ? 'subway' : 'car');
  const r = piRideMinutes(m, ride);
  return ride === 'car' ? `about ${r} min by car` : `${r} min by ${ride}`;
}

export function piProximity(meters: number, mode?: PiRideMode): string {
  return piProximityFromWalk(piWalkMinutes(meters), mode);
}

const UNIT_METERS: Record<string, number> = {
  ft: 0.3048, feet: 0.3048, foot: 0.3048,
  m: 1, meter: 1, meters: 1, metre: 1, metres: 1,
  km: 1000, kilometer: 1000, kilometers: 1000, kilometre: 1000, kilometres: 1000,
  mi: 1609.344, mile: 1609.344, miles: 1609.344,
  yd: 0.9144, yard: 0.9144, yards: 0.9144,
};

const NUM = '(\\d{1,3}(?:,\\d{3})+|\\d+(?:\\.\\d+)?)';
const UNIT = '(feet|foot|ft|meters|meter|metres|metre|kilometers|kilometer|kilometres|kilometre|km|miles|mile|mi|yards|yard|yd|m)';
const DIST_RE = new RegExp(`(?:\\b(?:about|around|roughly|approximately|approx\\.?|~)\\s*)?(?<![\\w$.])${NUM}(?:\\s*(?:-|–|to)\\s*${NUM})?[\\s-]*${UNIT}\\b\\.?(?![\\w²])`, 'gi');
const WALK_RE = /(?:\b(?:about|around|roughly|approximately|approx\.?|~)\s*)?(\d+)(?:\s*(?:-|–|to)\s*(\d+))?\s*(?:-|\s)?(?:minutes?|mins?|min)\.?[\s-]*(?:walk(?:ing)?|on foot|by foot)\b/gi;
const WALK_PREFIX_RE = /\bwalk(?:ing)?\s+(?:of\s+)?(?:about\s+|around\s+)?(\d+)\s*(?:minutes?|mins?|min)\b/gi;

const num = (s: string) => Number(s.replace(/,/g, ''));

/** Rewrites raw distances and long walk times in a Pi answer into the guardrail format. */
export function enforcePiProximity(text: string): string {
  if (!text) return text;
  let out = text.replace(DIST_RE, (whole: string, a: string, b: string | undefined, unit: string, offset: number, src: string) => {
    const before = src.slice(Math.max(0, offset - 16), offset).toLowerCase();
    const after = src.slice(offset + whole.length, offset + whole.length + 16).toLowerCase();
    if (/(sq\.?|square|cu\.?|cubic)\s*$/.test(before)) return whole;
    if (/^\s*(tall|high|wide|long|deep|ceilings?|by\s*\d|x\s*\d|×)/.test(after)) return whole;
    if (/(ceilings?|height|width|bed|table|couch|sofa)\s*(of|is|are)?\s*$/.test(before)) return whole;
    const u = unit.toLowerCase();
    // A bare "m" is only a distance when written lowercase and followed by a proximity cue or used as a distance.
    if (u === 'm' && (unit !== 'm' || !(/^\s*(away|from|to\b|north|south|east|west|down|up|off|outside)/.test(after) || /(within|about|around|is|at)\s*$/.test(before) || /^(about|around|roughly|approx)/i.test(whole)))) return whole;
    if (/^\s*(?:\/|per)\s*(?:min|minute|hour|hr|h|sec|second)/.test(after)) return whole;
    const meters = num(b ?? a) * UNIT_METERS[u];
    if (!Number.isFinite(meters) || meters <= 0) return whole;
    const trailingDot = whole.endsWith('.') && !/^(ft|mi|yd|m|km)$/.test(u) ? '.' : '';
    const endDot = whole.endsWith('.') && !trailingDot && /^\s*$|^\s+[A-Z]/.test(src.slice(offset + whole.length, offset + whole.length + 3)) ? '.' : trailingDot;
    return piProximity(meters) + endDot;
  });
  out = out.replace(WALK_RE, (whole: string, a: string, b: string | undefined) => {
    const mins = Number(b ?? a);
    if (mins > PI_WALK_LIMIT_MIN) return piProximityFromWalk(mins);
    return whole;
  });
  out = out.replace(WALK_PREFIX_RE, (whole: string, a: string) => (Number(a) > PI_WALK_LIMIT_MIN ? piProximityFromWalk(Number(a)) : whole));
  // Collapse "5 min walk (5 min walk)" or "5 min walk, about 5 min walk" left after rewriting both forms.
  const T = '(?:about )?\\d+ min (?:walk|by (?:car|subway|bus))';
  out = out.replace(new RegExp(`(${T})\\s*\\(\\s*(?:about |around |roughly |or )?${T}\\s*\\)`, 'gi'), '$1');
  out = out.replace(new RegExp(`(${T})\\s*(?:,|or|/|—|–|-)\\s*(?:about |around |roughly |approximately )?${T}`, 'gi'), '$1');
  out = out.replace(/\b(about|around|roughly|approximately)\s+about\s+/gi, 'about ');
  out = out.replace(/\b(a|an)\s+about\s+(\d+ min by car)/gi, 'about $2');
  return out;
}
