import { supabase } from '../lib/supabase';

export type CommutePair = { own: number; their: number; shared: number[] };

/**
 * For each candidate who set a commute, the overlap with the signed-in renter's own commute area (draft 130 RPC).
 * The server returns only the station overlap and the two area sizes: never a work location, a label or another person's area.
 * Fails soft (empty map): no commute set, RPC missing, or offline all mean "commute area unknown", which scores as neutral.
 */
export async function fetchCommuteOverlap(candidateIds: string[]): Promise<Map<string, CommutePair>> {
  const out = new Map<string, CommutePair>();
  if (!candidateIds.length) return out;
  try {
    const { data, error } = await supabase.rpc('roommate_commute_overlap', { p_candidate_ids: candidateIds.slice(0, 300) });
    if (error || !Array.isArray(data)) return out;
    for (const r of data as any[]) {
      out.set(String(r.candidate_id), { own: Number(r.own_count) || 0, their: Number(r.their_count) || 0, shared: (r.shared || []).map(Number) });
    }
  } catch { /* neutral */ }
  return out;
}

export type GroupCommute = { membersWithCommute: number; memberCount: number; shared: number[]; /** draft 134: smallest member area size (a count) */ minAreaCount?: number | null };

/** Stations that work for every group member who set a commute (draft 130 RPC; members only). Nobody's destination or minutes are returned. */
export async function fetchGroupCommuteOverlap(groupId: string): Promise<GroupCommute | null> {
  try {
    const { data, error } = await supabase.rpc('group_commute_overlap', { p_group_id: groupId });
    const r: any = Array.isArray(data) ? data[0] : data;
    if (error || !r) return null;
    return { membersWithCommute: Number(r.members_with_commute) || 0, memberCount: Number(r.member_count) || 0, shared: (r.shared || []).map(Number), minAreaCount: r.min_area_count == null ? null : Number(r.min_area_count) };
  } catch { return null; }
}
