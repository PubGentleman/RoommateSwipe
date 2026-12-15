/**
 * High-match alerts for hosts (matching gaps item 8, Dec 15 2026). Pure logic, unit-tested; the cron function is
 * supabase/functions/notify-host-match-alerts. Behind HOST_MATCH_ALERTS_ENABLED (default false).
 *
 * Rules: a renter who signed up or updated since the listing's last digest, scoring >= HOST_MATCH_ALERT_MIN_SCORE on the shared
 * host-side fit (listingFit.ts; a pet conflict is never a match), not alerted before for this listing. At most ONE digest per
 * listing per day (also enforced by host_match_alert_digests' primary key (listing_id, digest_date)). The message carries a count
 * and the listing title only: no names, no attributes.
 */
import { scoreRenterForListing, renterFactsFromRow, hostListingFactsFromRow } from './listingFit.ts';
import { HOST_MATCH_ALERT_MIN_SCORE, HOST_MATCH_ALERT_INTERVAL_HOURS } from '../matchingGapsFlags.ts';

export interface AlertRenterRow { user_id: string; [k: string]: any }

export function hostDigestDue(lastSentAt: string | null | undefined, now: Date = new Date()): boolean {
  if (!lastSentAt) return true;
  const t = Date.parse(lastSentAt);
  return !Number.isFinite(t) || now.getTime() - t >= HOST_MATCH_ALERT_INTERVAL_HOURS * 3600_000;
}

/** The digest's calendar day in New York (one digest per listing per day). */
export function digestDate(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  return parts; // YYYY-MM-DD
}

/** High-match renters for one listing, best first. */
export function pickHighMatchRenters(
  listingRow: Record<string, any>,
  renters: AlertRenterRow[],
  opts: { alreadyAlerted?: Iterable<string>; excludeIds?: Iterable<string>; minScore?: number; today?: string } = {},
): Array<{ id: string; score: number }> {
  const skip = new Set<string>([...(opts.alreadyAlerted ?? []), ...(opts.excludeIds ?? [])]);
  const min = opts.minScore ?? HOST_MATCH_ALERT_MIN_SCORE;
  const facts = hostListingFactsFromRow(listingRow);
  const out: Array<{ id: string; score: number }> = [];
  for (const r of renters) {
    if (!r?.user_id || skip.has(r.user_id) || r.user_id === listingRow.host_id) continue;
    const fit = scoreRenterForListing(renterFactsFromRow(r), facts, { today: opts.today });
    if (fit.status !== 'ok' || fit.score < min) continue;
    out.push({ id: r.user_id, score: fit.score });
  }
  return out.sort((a, b) => b.score - a.score);
}

export function hostDigestCopy(count: number, listingTitle: string | null | undefined): { title: string; body: string } {
  const t = String(listingTitle ?? '').trim().slice(0, 60) || 'your listing';
  return {
    title: count === 1 ? 'A strong renter match' : `${count} strong renter matches`,
    body: count === 1 ? `A new renter looks like a great fit for ${t}.` : `${count} new renters look like a great fit for ${t}.`,
  };
}
