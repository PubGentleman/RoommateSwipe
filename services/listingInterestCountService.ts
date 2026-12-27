/**
 * Non-blocking aggregate interest count & signed-in renter interest state for apartment cards.
 * - Cross-renter counts come ONLY from an aggregate RPC (`get_listing_interest_counts`) returning
 *   (listing_id, interest_count) with zero renter PII. If the RPC is not yet deployed, falls back
 *   cleanly to {} so cards never error or fabricate counts.
 * - Signed-in renter's own interested listing IDs come directly from `interest_cards` where
 *   `sender_id = userId` (allowed by existing RLS).
 */
import { supabase } from '../lib/supabase';

export async function fetchListingInterestCounts(
  listingIds: string[]
): Promise<Record<string, number>> {
  const unique = Array.from(new Set(listingIds.map((id) => String(id || '').trim()).filter(Boolean)));
  if (!unique.length) return {};
  try {
    const { data, error } = await supabase.rpc('get_listing_interest_counts', {
      p_listing_ids: unique,
    });
    if (error || !Array.isArray(data)) return {};
    const out: Record<string, number> = {};
    for (const row of data as Array<{ listing_id?: string; interest_count?: number }>) {
      const id = row?.listing_id ? String(row.listing_id) : '';
      const count = typeof row?.interest_count === 'number' ? Math.floor(row.interest_count) : Number(row?.interest_count);
      if (id && Number.isFinite(count) && count > 0) {
        out[id] = count;
      }
    }
    return out;
  } catch {
    return {};
  }
}

export async function fetchMyInterestedListingIds(userId: string | null | undefined): Promise<Set<string>> {
  if (!userId) return new Set();
  try {
    const { data, error } = await supabase
      .from('interest_cards')
      .select('listing_id')
      .eq('sender_id', userId)
      .in('action', ['like', 'super_interest'])
      .not('listing_id', 'is', null);
    if (error || !Array.isArray(data)) return new Set();
    const out = new Set<string>();
    for (const row of data as Array<{ listing_id?: string | null }>) {
      if (row?.listing_id) out.add(String(row.listing_id));
    }
    return out;
  } catch {
    return new Set();
  }
}
