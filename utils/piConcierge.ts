/**
 * Chat-first Pi concierge helpers (Wave 2 Batch 2B). Shared by mobile web, desktop web, iOS and Android.
 * Three smart tabs, up to four starter pills each, and inline Room / Roommate / Group cards in the thread.
 */
import { PI_NEARBY_CHIPS } from './piNearbyChips';
import {
  PI_STARTER_CATALOG, PI_STARTER_PILL_CAP, eligiblePiStarterPrompts, piStarterLabel,
  type PiStarterAudience, type PiStarterChip, type PiStarterIntentId, type PiStarterPrompt,
} from './piStarterPrompts';

export type PiTabId = 'ask' | 'matches' | 'area';

export const PI_TABS: ReadonlyArray<{ id: PiTabId; label: string }> = [
  { id: 'ask', label: 'Ask Pi' },
  { id: 'matches', label: 'Matches' },
  { id: 'area', label: 'Commute & Area' },
];

export const PI_PREFILL_NOTE = 'Prefills your message only. Nothing is sent until you press Send.';

export type PiPill = { key: string; label: string; question: string; chip?: PiStarterChip; intent?: PiStarterIntentId; nearby?: boolean };

const fromCatalog = (p: PiStarterPrompt, audience: PiStarterAudience): PiPill => ({
  key: p.id, label: piStarterLabel(p, audience), question: p.question, chip: p.chip, intent: p.id,
});

const AREA_PILLS: PiPill[] = [
  { key: 'commute_subway', label: 'Commute to Midtown', question: 'How long is the commute to Midtown?', intent: 'commute_subway' },
  { key: 'nearby_transit', label: 'Closest subway?', question: 'How close is the closest subway or bus stop?', nearby: true },
  { key: 'nearby_food', label: 'Restaurants nearby?', question: 'What restaurants are nearby?', nearby: true },
  { key: 'nearby_grocery', label: 'Nearest grocery store?', question: 'How close is the nearest grocery store?', nearby: true },
];

const MATCH_ORDER: PiStarterIntentId[] = ['rooms_budget', 'solo_whole_apartments', 'roommates_compatibility', 'rent_split_groups', 'compare_saved', 'refine_filters', 'move_in_cost'];

export function piTabPills(tab: PiTabId, opts: { audience: PiStarterAudience; ranked: PiStarterPrompt[]; listingContext?: boolean }): PiPill[] {
  const { audience, ranked, listingContext } = opts;
  const cap = (l: PiPill[]) => {
    const seen = new Set<string>();
    return l.filter((p) => (seen.has(p.key) ? false : (seen.add(p.key), true))).slice(0, PI_STARTER_PILL_CAP);
  };
  if (tab === 'area') return cap(AREA_PILLS);
  if (tab === 'matches') {
    const ok = new Set(eligiblePiStarterPrompts(audience).map((p) => p.id));
    return cap(MATCH_ORDER.filter((id) => ok.has(id)).map((id) => fromCatalog(PI_STARTER_CATALOG.find((p) => p.id === id)!, audience)));
  }
  const nearby = listingContext ? PI_NEARBY_CHIPS.map((c) => ({ key: c.key, label: c.label, question: c.question, nearby: true })) : [];
  return cap([...nearby, ...ranked.map((p) => fromCatalog(p, audience))]);
}

export type PiCardKind = 'listing' | 'roommate' | 'group';
type PickLike = { kind: PiCardKind; id: string; title: string; neighborhood: string | null };

export function isPiDraftQuestion(q: string, chip?: string | null): boolean {
  return chip === 'write_intro' || /\b(write|draft)\b.*\b(intro|introduction|opener|message)\b/i.test(q);
}

export function isPiAreaQuestion(q: string): boolean {
  return /\bcommut|\bsubway|\btrains?\b|\btransit\b|\bbus\b|\bnearby\b|\bnearest\b|\bclosest\b|\bgrocer|\brestaurants?\b|\bparks?\b/i.test(q);
}

/** Real picks to drop into the thread under a Pi reply. */
export function piInlineCards<T extends PickLike>(question: string, answer: string, picks: T[], chip?: string | null): T[] {
  if (!picks.length || isPiDraftQuestion(question, chip) || chip === 'refine_filters') return [];
  const q = question.toLowerCase();
  const a = answer.toLowerCase();
  const mentioned = picks.filter((p) => (p.title.length > 3 && a.includes(p.title.toLowerCase())) || (!!p.neighborhood && p.neighborhood.length > 3 && q.includes(p.neighborhood.toLowerCase())));
  const kinds = new Set<PiCardKind>();
  if (/\broommates?\b|compatib|fits? me|who (should|could) i live/.test(q)) kinds.add('roommate');
  if (/\bgroups?\b|team up|rent split|split (the )?rent/.test(q)) kinds.add('group');
  if (/\brooms?\b|apartments?|listings?|places? to live|budget|studio|\d ?br\b|bedroom|\bmatch(es)?\b|picks?\b|recommend|suggest/.test(q) || isPiAreaQuestion(q)) kinds.add('listing');
  if (/\bmatch(es)?\b|\bpicks?\b|recommend/.test(q)) { kinds.add('roommate'); kinds.add('group'); }
  const out: T[] = [];
  for (const p of [...mentioned, ...picks.filter((x) => kinds.has(x.kind))]) if (!out.includes(p)) out.push(p);
  return out.slice(0, 3);
}

export function piCardKindLabel(kind: PiCardKind, tag?: string): string {
  if (kind === 'roommate') return 'Roommate';
  if (kind === 'group') return 'Group';
  return /whole|entire/i.test(tag || '') ? 'Apartment' : 'Room';
}

export function piGreeting(name?: string | null, hour = new Date().getHours()): string {
  const part = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const first = String(name || '').trim().split(/\s+/)[0];
  return first && !first.includes('@') ? `${part}, ${first}` : part;
}
