import type { Category } from './config.ts';
import type { MatchResult } from './scoring.ts';
import { DEALBREAKER_LABELS } from './dealbreakers.ts';
import { mentionsProtectedCharacteristic } from './fairHousing.ts';

export interface WhyYouMatch {
  reasons: string[];   // 2–3 strengths, from the actual breakdown
  concern?: string;    // at most one, from a high-weight low-similarity category
  confidenceNote?: string;
  /** Information only (pet allergy listed, service/support animal). Never part of the score. */
  notes?: string[];
}

const MIN_STRENGTH = 0.7;

/**
 * Deterministic "why you match": top categories by contributed points with
 * high similarity. Text comes only from category details (lifestyle facts).
 */
export function whyYouMatch(result: MatchResult, max = 3): WhyYouMatch {
  if (result.dealbreaker) {
    return { reasons: [], concern: `Conflicts with a dealbreaker (${DEALBREAKER_LABELS[result.dealbreaker.id]})` };
  }
  const known = result.categories.filter((c) => c.similarity !== null && c.detail);
  const ranked = known
    .filter((c) => (c.similarity ?? 0) >= MIN_STRENGTH)
    .sort((a, b) => b.points - a.points || b.weight - a.weight);
  const top = ranked.slice(0, max);
  // Transportation is a big part of the match: always show the best commute/train reason, even when three other reasons outrank it.
  const transit = ranked.find((c) => c.category === 'commuteArea') ?? ranked.find((c) => c.category === 'transit');
  if (transit && !top.includes(transit) && top.length >= max) top[top.length - 1] = transit;
  const strengths = top
    .map((c) => c.detail!)
    .filter((t) => !mentionsProtectedCharacteristic(t));
  const weak = known
    .filter((c) => (c.similarity ?? 1) <= 0.3 && c.weight >= 5)
    .sort((a, b) => b.weight - a.weight)[0];
  const out: WhyYouMatch = { reasons: strengths.length ? strengths : ['Not enough shared details yet to explain this match'] };
  if (weak?.detail && !mentionsProtectedCharacteristic(weak.detail)) out.concern = weak.detail;
  // A hard pet conflict is always the concern shown (it caps the score), and never names anyone.
  if (result.petConflict) out.concern = `${result.petConflict.label}: ${result.petConflict.detail ?? 'one of you has a pet and the other cannot live with pets'}`;
  if (result.petNotes?.length) out.notes = result.petNotes;
  if (result.confidence < 0.5) out.confidenceNote = 'Based on a partly completed profile';
  return out;
}

export const CATEGORY_LABELS: Record<Category, string> = {
  location: 'Location', budget: 'Budget', sleep: 'Sleep schedule', cleanliness: 'Cleanliness',
  smoking: 'Smoking', guests: 'Guests', noise: 'Noise', moveIn: 'Move-in timing', pets: 'Pets',
  habits: 'Household habits', work: 'Work hours & WFH days', expenses: 'Shared expenses', interests: 'Interests', transit: 'Train lines', commuteArea: 'Commute areas',
};

// ---------------------------------------------------------------------------
// Optional Pi polish that cannot add claims
// ---------------------------------------------------------------------------
export function buildPolishPrompt(why: WhyYouMatch): string {
  const lines = [...why.reasons.map((r) => `- ${r}`), ...(why.concern ? [`- Consider: ${why.concern}`] : [])];
  return (
    'Rewrite each bullet below as one short, warm sentence for a roommate app. ' +
    'Keep the same number of bullets, in the same order. Do not add any fact, number, place, ' +
    'trait or claim that is not in the bullet. Do not mention any personal characteristic. ' +
    'Return JSON: {"lines": string[]}.\n' + lines.join('\n')
  );
}

const numbersIn = (s: string) => (s.match(/\$?\d[\d,.]*/g) ?? []).map((n) => n.replace(/[$,]/g, ''));
const STOP = new Set(['the', 'and', 'you', 'your', 'both', 'with', 'are', 'for', 'that', 'this', 'have', 'like', 'each', 'other', 'about', 'very', 'same', 'similar', 'one', 'of', 'a', 'an', 'to', 'in', 'on', 'is', 'it', 'be', 'as', 'at', 'or', 'all', 'can', 'will', 'two', 'great', 'nice', 'love', 'enjoy', 'share', 'shared', 'match', 'matches', 'well', 'really', 'roommate', 'roommates', 'home', 'living', 'live', 'together', 'consider', 'might', 'may', 'want', 'wants', 'seem', 'seems', 'just', 'which', 'means', 'should', 'make', 'makes', 'easy', 'easier', 'good', 'fit']);
const capitalized = (s: string) => (s.match(/\b[A-Z][a-z]{2,}\b/g) ?? []).filter((w) => !STOP.has(w.toLowerCase()));

/**
 * Accept Pi's rewrite only if it has the same number of lines, introduces no
 * new numbers or proper nouns, mentions no protected characteristic, and stays short.
 * Otherwise return the deterministic lines.
 */
export function acceptPolish(why: WhyYouMatch, polished: unknown): string[] {
  const original = [...why.reasons, ...(why.concern ? [`Consider: ${why.concern}`] : [])];
  const lines = (polished as { lines?: unknown })?.lines;
  if (!Array.isArray(lines) || lines.length !== original.length) return original;
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const p = lines[i];
    if (typeof p !== 'string' || !p.trim() || p.length > 160) return original;
    if (mentionsProtectedCharacteristic(p)) return original;
    const srcNums = new Set(numbersIn(original[i]));
    if (numbersIn(p).some((n) => !srcNums.has(n))) return original;
    const srcCaps = new Set(capitalized(original[i]).map((w) => w.toLowerCase()));
    if (capitalized(p).some((w) => !srcCaps.has(w.toLowerCase()) && i > -1 && p.indexOf(w) !== 0)) return original;
    out.push(p.trim());
  }
  return out;
}
