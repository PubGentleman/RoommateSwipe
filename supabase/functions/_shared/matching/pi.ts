/**
 * Pi / AI payload allowlist (Legal memo item 4, Flag 4).
 * Pi receives only these lifestyle fields, keyed by a pseudonymous id.
 * No name, age, birthday, zodiac, gender, gender preference, occupation,
 * cultural/religious answers, income, verification data or photos.
 */
import type { MatchProfile } from './profile.ts';
import { FAIR_HOUSING_PROMPT_RULE, mentionsProtectedCharacteristic } from './fairHousing.ts';

export const PI_ALLOWED_FIELDS = [
  'sleep', 'cleanliness', 'noise', 'guests', 'smoking', 'pets', 'budget_band', 'neighborhoods',
  'move_in_window', 'wfh_days', 'work_hours', 'home_during_day', 'household_habits',
  'shared_expenses', 'ideal_roommate_text',
] as const;
export type PiAllowedField = (typeof PI_ALLOWED_FIELDS)[number];
export type PiProfilePayload = { ref: string } & Partial<Record<PiAllowedField, unknown>>;

/**
 * Per-request pseudonymous references (R4): c1, c2, … assigned in order. The
 * ref → real-id map stays on the server and is never sent to the model, and a
 * ref means nothing outside the request that created it.
 */
export class PiRefRegistry {
  private byId = new Map<string, string>();
  private byRef = new Map<string, string>();
  constructor(private prefix = 'c') {}
  ref(realId: string): string {
    let r = this.byId.get(realId);
    if (!r) { r = `${this.prefix}${this.byId.size + 1}`; this.byId.set(realId, r); this.byRef.set(r, realId); }
    return r;
  }
  resolve(ref: unknown): string | undefined { return typeof ref === 'string' ? this.byRef.get(ref.trim()) : undefined; }
  has(ref: unknown): boolean { return this.resolve(ref) !== undefined; }
}

/** Short non-reversible hash of the exact payload text, for "what was sent" logs (R4). */
export function payloadHash(text: string): string {
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); h1 = Math.imul(h1 ^ c, 0x01000193); h2 = Math.imul(h2 ^ c, 0x5bd1e995); }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

/** Stable pseudonym (FNV-1a) — not reversible to a name; the caller keeps the map. Prefer PiRefRegistry. */
export function pseudonymousId(realId: string, salt: string): string {
  let h = 0x811c9dc5;
  const s = `${salt}:${realId}`;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return `P-${(h >>> 0).toString(36).toUpperCase()}`;
}

const SLEEP_TEXT: Record<string, string> = { early: 'early bird', late: 'night owl', flexible: 'flexible', irregular: 'irregular hours' };
const GUEST_TEXT = ['prefers no guests', 'guests rarely', 'guests occasionally', 'guests frequently'];
const QUIZ_TEXT: Record<string, string> = { q1: 'evenings', q2: 'communication', q3: 'kitchen/dishes', q4: 'roommate relationship', q5: 'commute window' };

function budgetBand(b?: number): string | undefined {
  if (!b) return undefined;
  const lo = Math.floor(b / 250) * 250;
  return `$${lo}-$${lo + 250}`;
}
function moveInWindow(s?: string): string | undefined {
  if (!s) return undefined;
  const d = new Date(s);
  if (isNaN(d.getTime())) return undefined;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/**
 * Remove protected-class content from free text before Pi sees it (item 7).
 * Sentences mentioning a protected characteristic are dropped entirely.
 */
export function scrubFreeText(text: string | null | undefined, max = 400): string | undefined {
  if (!text) return undefined;
  const kept = text
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '')
    .replace(/\+?\d[\d\s().-]{7,}\d/g, '')
    .split(/(?<=[.!?\n])\s+/)
    .filter((s) => s.trim() && !mentionsProtectedCharacteristic(s));
  const out = kept.join(' ').trim();
  return out ? out.slice(0, max) : undefined;
}

export function buildPiProfilePayload(p: MatchProfile, saltOrRegistry: string | PiRefRegistry, idealRoommateText?: string | null): PiProfilePayload {
  const habits = Object.entries(p.quiz).map(([k, v]) => `${QUIZ_TEXT[k] ?? k}: ${v}`);
  const payload: PiProfilePayload = {
    ref: typeof saltOrRegistry === 'string' ? pseudonymousId(p.id, saltOrRegistry) : saltOrRegistry.ref(p.id),
    sleep: p.sleep ? SLEEP_TEXT[p.sleep] : undefined,
    cleanliness: p.cleanliness !== undefined ? `${p.cleanliness}/5` : undefined,
    noise: p.noise !== undefined ? `${p.noise}/5 (1 quiet, 5 lively)` : undefined,
    guests: p.guests !== undefined ? GUEST_TEXT[p.guests] : undefined,
    smoking: p.smoking,
    pets: p.petsOwn ? 'has a pet' : p.petsAccept === false ? 'prefers pet-free' : p.petsAccept ? 'open to pets' : undefined,
    budget_band: budgetBand(p.budget),
    neighborhoods: p.neighborhoods.length ? p.neighborhoods.slice(0, 5) : undefined,
    move_in_window: moveInWindow(p.moveIn),
    wfh_days: p.wfhDays,
    work_hours: p.workHours,
    home_during_day: p.homeDuringDay,
    household_habits: habits.length ? habits : undefined,
    shared_expenses: p.expenses,
    ideal_roommate_text: scrubFreeText(idealRoommateText),
  };
  for (const k of Object.keys(payload) as Array<keyof PiProfilePayload>) if (payload[k] === undefined) delete payload[k];
  return payload;
}

export function serializePiPayload(label: string, payload: PiProfilePayload): string {
  return `${label} [${payload.ref}]:\n` + Object.entries(payload).filter(([k]) => k !== 'ref')
    .map(([k, v]) => `- ${k}: ${Array.isArray(v) ? v.join(', ') : typeof v === 'object' ? JSON.stringify(v) : String(v)}`)
    .join('\n');
}

/** Append the fair-housing rule to any Pi system prompt. */
export function withFairHousingRule(systemPrompt: string): string {
  return `${systemPrompt}\n\n${FAIR_HOUSING_PROMPT_RULE}\nRefer to people only by the reference id you are given.`;
}

/** Minimal JSON-schema-style validation for Pi outputs, plus a protected-term filter. */
export type FieldSpec = 'string' | 'number' | 'boolean' | 'string[]';
export function validatePiOutput<T extends Record<string, unknown>>(raw: unknown, schema: Record<string, FieldSpec>, maxLen = 600): T | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [key, spec] of Object.entries(schema)) {
    const v = obj[key];
    if (v === undefined) continue;
    if (spec === 'string[]') {
      if (!Array.isArray(v) || !v.every((x) => typeof x === 'string')) return null;
      if ((v as string[]).some((x) => x.length > maxLen || mentionsProtectedCharacteristic(x))) return null;
    } else if (typeof v !== spec) return null;
    if (spec === 'string' && ((v as string).length > maxLen || mentionsProtectedCharacteristic(v as string))) return null;
    out[key] = v;
  }
  return out as T;
}

/** hard_nos must never encode protected classes ("no kids", "no Section 8", "women only"...). */
export function filterHardNos(hardNos: unknown): string[] {
  if (!Array.isArray(hardNos)) return [];
  return hardNos.filter((h): h is string => typeof h === 'string' && !!h.trim() && !mentionsProtectedCharacteristic(h)).slice(0, 10);
}
