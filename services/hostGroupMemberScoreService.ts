import { supabase } from '../lib/supabase';
import type { HostGroupScoreKind } from './hostGroupScoreService';

export interface HostMemberScore {
  userId: string;
  /** null = not enough data for this member. */
  score: number | null;
  kind: HostGroupScoreKind;
}

/**
 * Server-computed, display-only per-member scores for the host group detail (public.host_group_member_scores).
 * listingId null = "All my listings": the server scores against the same listing as the group badge.
 * Any error (including the RPC not existing yet) returns an empty map, so member cards show no pill.
 */
export async function loadHostGroupMemberScores(
  groupId: string,
  listingId: string | null,
): Promise<Map<string, HostMemberScore>> {
  const out = new Map<string, HostMemberScore>();
  if (!groupId) return out;
  try {
    const { data, error } = await (supabase as any).rpc('host_group_member_scores', {
      group_id: groupId,
      listing_id: listingId,
    });
    if (error || !Array.isArray(data)) return out;
    for (const row of data) {
      const kind = row?.kind === 'pi' ? 'pi' : row?.kind === 'listing_fit' ? 'listing_fit' : null;
      if (!row?.user_id || !kind) continue;
      const raw = row?.score;
      const n = raw === null || raw === undefined ? null : Number(raw);
      const score = n !== null && Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : null;
      out.set(String(row.user_id), { userId: String(row.user_id), score, kind });
    }
  } catch {
    return out;
  }
  return out;
}

/**
 * Member pill text.
 * - score present: "82% Pi Match" or "70% Listing fit"
 * - live-in (pi) with null score: "Not enough Pi answers yet"
 * - listing fit with null score, or no row: null (show nothing)
 */
export function hostMemberScoreLabel(s: HostMemberScore | undefined | null): string | null {
  if (!s) return null;
  if (s.score === null) return s.kind === 'pi' ? 'Not enough Pi answers yet' : null;
  return s.kind === 'pi' ? `${s.score}% Pi Match` : `${s.score}% Listing fit`;
}
