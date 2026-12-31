import { supabase } from './supabase';

/** Discovery filter matching the publicly visible listing rules. NULL optional flags mean false. */
export function filterVisibleListings<T extends { eq: any; or: any; is: any }>(query: T): T {
  return query
    .eq('is_active', true)
    .or('is_rented.is.null,is_rented.eq.false')
    .or('is_paused.is.null,is_paused.eq.false')
    .or('auto_hidden.is.null,auto_hidden.eq.false')
    .or('is_archived.is.null,is_archived.eq.false')
    .is('hidden_by_account_deletion', null);
}

export function isVisibleListing(l: any): boolean {
  return !!l && l.is_active === true && l.is_rented !== true && l.is_paused !== true
    && l.auto_hidden !== true && l.is_archived !== true && l.hidden_by_account_deletion == null;
}

/** listings has no review_count in production; derive it from published reviews. */
export async function attachListingReviewCounts<T extends { id?: string | null }>(
  listings: T[] | null | undefined,
): Promise<Array<T & { review_count: number }>> {
  if (!listings || listings.length === 0) return [];
  const ids = Array.from(new Set(listings.map(l => l.id).filter((id): id is string => !!id)));
  const counts = new Map<string, number>();
  try {
    for (let i = 0; i < ids.length; i += 100) {
      const chunk = ids.slice(i, i + 100);
      const { data, error } = await supabase
        .from('property_reviews')
        .select('listing_id')
        .eq('status', 'published')
        .in('listing_id', chunk);
      if (error) continue;
      for (const row of (data || []) as any[]) {
        counts.set(row.listing_id, (counts.get(row.listing_id) || 0) + 1);
      }
    }
  } catch {
    // Review counts are supplementary; do not drop listings or show an error.
  }
  return listings.map(l => ({ ...l, review_count: counts.get(l.id as string) || 0 }));
}
