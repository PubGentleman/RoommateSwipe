/**
 * "Notify me when new people who fit join" (empty-deck action c). Pure logic, unit-tested.
 * Same bar as the deck: hard filters + dealbreakers + rankScore ≥ threshold. Never pads.
 */
import { DECK } from './config.ts';
import type { MatchProfile } from './profile.ts';
import { scoreMatch } from './scoring.ts';
import { passesHardFilters, type DeckFilters } from './filters.ts';

export const ALERT_MIN_INTERVAL_HOURS = 24;

export function alertDue(lastNotifiedAt: string | null | undefined, now: Date = new Date()): boolean {
  if (!lastNotifiedAt) return true;
  const t = new Date(lastNotifiedAt).getTime();
  return !Number.isFinite(t) || now.getTime() - t >= ALERT_MIN_INTERVAL_HOURS * 3600_000;
}

export function newFitsForAlert(
  viewer: MatchProfile,
  candidates: MatchProfile[],
  opts: { filters?: DeckFilters; excludeIds?: Iterable<string>; minScore?: number | null } = {},
): string[] {
  const exclude = new Set(opts.excludeIds ?? []);
  const min = Math.max(DECK.MIN_SCORE, opts.minScore ?? 0);
  const out: string[] = [];
  for (const c of candidates) {
    if (c.id === viewer.id || exclude.has(c.id)) continue;
    if (!passesHardFilters(viewer, c, opts.filters)) continue;
    const r = scoreMatch(viewer, c);
    if (r.dealbreaker || r.rankScore < min) continue;
    out.push(c.id);
  }
  return out;
}
