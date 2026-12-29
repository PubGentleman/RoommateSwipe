/**
 * Live-in host gender access (Dec 24 2026). Reads the host's saved Settings toggle and asks the server for renter gender labels.
 *
 * Server enforcement: public.live_in_host_renter_genders (draft 196, NOT APPLIED) checks ownership, the individual-host rule,
 * the live-in listing gate and the Settings toggle, and returns nothing otherwise. Until draft 196 is applied the RPC does not
 * exist, so this returns an empty map and no gender is shown (fail closed).
 *
 * Known limit until a column-privilege change: users.gender is still SELECTable by any signed-in user (draft 90, so roommate
 * cards can show it). Host screens here no longer request it, but a modified client could. Tightening that needs a future
 * migration that revokes users.gender and serves roommate cards through a roommate-only RPC.
 */
import { supabase } from '../lib/supabase';
import { fetchMyProfileRow } from '../lib/publicColumns';
import { hostVisibleGenderLabel } from '../utils/liveInHostGenderAccess';

export type GenderLabel = 'Female' | 'Male' | 'Non-binary';

/** The host's saved Settings toggle. Missing column (draft 196 not applied) or any error => false (OFF). */
export async function fetchMyLiveInHostGenderOptIn(): Promise<boolean> {
  try {
    const { data, error } = await fetchMyProfileRow();
    if (error || !data) return false;
    return (data as any).live_in_host_gender_opt_in === true;
  } catch {
    return false;
  }
}

/** Save the Settings toggle on the host's own profile row. Returns false when it could not be saved (e.g. draft 196 not applied). */
export async function saveMyLiveInHostGenderOptIn(userId: string, on: boolean): Promise<boolean> {
  try {
    const { data, error } = await supabase.from('profiles').update({ live_in_host_gender_opt_in: on } as any).eq('user_id', userId).select('user_id');
    return !error && Array.isArray(data) && data.length > 0;
  } catch {
    return false;
  }
}

/** Gender labels the server allows this host to see for these renters on this listing. Empty map when not allowed or unavailable. */
export async function fetchLiveInHostRenterGenders(listingId: string | null | undefined, renterIds: string[]): Promise<Map<string, GenderLabel>> {
  const out = new Map<string, GenderLabel>();
  if (!listingId || renterIds.length === 0) return out;
  try {
    for (let i = 0; i < renterIds.length; i += 200) {
      const { data, error } = await supabase.rpc('live_in_host_renter_genders', {
        p_listing_id: listingId,
        p_renter_ids: renterIds.slice(i, i + 200),
      } as any);
      if (error || !Array.isArray(data)) return new Map();
      for (const row of data as Array<{ renter_id: string; gender: string | null }>) {
        const label = hostVisibleGenderLabel(row.gender);
        if (row.renter_id && label) out.set(row.renter_id, label);
      }
    }
  } catch {
    return new Map();
  }
  return out;
}

/** The host's own listings with the fields the live-in gate needs. */
export async function fetchMyListingsForGenderGate(hostId: string): Promise<any[]> {
  const { data, error } = await supabase
    .from('listings')
    .select('id, host_id, room_type, listing_type, host_lives_in, not_publicly_assisted_attested_at, is_active')
    .eq('host_id', hostId);
  if (error || !Array.isArray(data)) return [];
  return data;
}

/**
 * Filters candidate renter IDs for a live-in host's Roommates deck for ONE specific listing.
 * Server-enforced via public.filter_host_deck_candidates: returns all IDs unfiltered when the listing
 * is not an attested room_in_host_home listing or has preference = 'any'. Never exposes raw gender values.
 */
export async function filterHostDeckCandidateIds(
  listingId: string | null | undefined,
  renterIds: string[],
): Promise<Set<string>> {
  if (!listingId || renterIds.length === 0) return new Set(renterIds);
  const unique = [...new Set(renterIds)];
  const allowed = new Set<string>();
  try {
    for (let i = 0; i < unique.length; i += 200) {
      const chunk = unique.slice(i, i + 200);
      const { data, error } = await supabase.rpc('filter_host_deck_candidates', {
        p_listing_id: listingId,
        p_renter_ids: chunk,
      } as any);
      if (error || !Array.isArray(data)) return new Set(renterIds);
      for (const row of data as unknown[]) {
        const id = typeof row === 'string' ? row : (row as { filter_host_deck_candidates?: string } | null)?.filter_host_deck_candidates;
        if (id) allowed.add(id);
      }
    }
    return allowed;
  } catch {
    return new Set(renterIds);
  }
}
