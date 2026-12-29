import { supabase } from '../lib/supabase';

export type HostGroupScoreKind = 'pi' | 'listing_fit';

export interface HostGroupScore {
  groupId: string;
  score: number;
  kind: HostGroupScoreKind;
  listingId: string;
}

/**
 * Server-computed, display-only scores for the host Groups swipe deck (public.host_group_scores).
 * listingId null = "All my listings": the server returns the best-fit listing for each group.
 * Any error (including the RPC not existing yet) returns an empty map, so the card shows no badge.
 */
export async function loadHostGroupScores(listingId: string | null): Promise<Map<string, HostGroupScore>> {
  const out = new Map<string, HostGroupScore>();
  try {
    const { data, error } = await (supabase as any).rpc('host_group_scores', { listing_id: listingId });
    if (error || !Array.isArray(data)) return out;
    for (const row of data) {
      const score = Number(row?.score);
      const kind = row?.kind === 'pi' ? 'pi' : row?.kind === 'listing_fit' ? 'listing_fit' : null;
      if (!row?.group_id || !kind || !Number.isFinite(score)) continue;
      out.set(String(row.group_id), {
        groupId: String(row.group_id),
        score: Math.max(0, Math.min(100, Math.round(score))),
        kind,
        listingId: String(row.listing_id ?? ''),
      });
    }
  } catch {
    return out;
  }
  return out;
}

/** Badge text. "All my listings" adds the best-fit listing name. */
export function hostGroupScoreLabel(
  s: HostGroupScore | undefined | null,
  scopeIsAll: boolean,
  listingShortName: string | null | undefined,
): string | null {
  if (!s) return null;
  const base = s.kind === 'pi' ? `${s.score}% Pi Match` : `${s.score}% Listing fit`;
  if (scopeIsAll && listingShortName) return `${base} · Best fit: ${listingShortName}`;
  return base;
}
