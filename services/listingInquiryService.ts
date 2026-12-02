import { supabase } from '../lib/supabase';

/**
 * Listing detail data access, written against the live schema:
 *  - matches(user_id_1, user_id_2, match_type, status, listing_id)   (RLS: you must be user_id_1 on insert)
 *  - property_reviews(review_text, reviewer_id -> users)
 *  - users public columns only: full_name, first_name, avatar_url, host_avg_rating
 */

export type ListingReview = { id: string; rating: number; comment: string; author: string; created_at?: string };
export type HostSummary = { id: string; name: string; photo?: string; rating?: number };

export async function fetchHostSummary(hostId: string): Promise<HostSummary | null> {
  const { data, error } = await supabase
    .from('users')
    .select('id, full_name, first_name, last_name, avatar_url, host_avg_rating')
    .eq('id', hostId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const d: any = data;
  const name = (d.full_name || [d.first_name, d.last_name].filter(Boolean).join(' ') || '').trim() || 'Host';
  return { id: d.id, name, photo: d.avatar_url || undefined, rating: d.host_avg_rating != null ? Number(d.host_avg_rating) : undefined };
}

export async function fetchListingReviews(listingId: string, limit = 6): Promise<ListingReview[]> {
  const { data, error } = await supabase
    .from('property_reviews')
    .select('id, rating, review_text, created_at, reviewer:users!reviewer_id(full_name, first_name)')
    .eq('listing_id', listingId)
    .eq('status', 'published')
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data || []).map((x: any) => ({
    id: x.id,
    rating: x.rating,
    comment: x.review_text || '',
    created_at: x.created_at,
    author: (x.reviewer?.full_name || x.reviewer?.first_name || 'Renter') as string,
  }));
}

/**
 * Find or create the conversation between the signed-in renter and a listing's host.
 * Returns the match id. Throws a real error (never swallowed) if it cannot.
 */
export async function startListingInquiry(userId: string, hostId: string, listingId?: string | null): Promise<string> {
  if (!userId || !hostId) throw new Error('Missing user or host');
  if (userId === hostId) throw new Error('You cannot message your own listing');

  const { data: existing, error: findErr } = await supabase
    .from('matches')
    .select('id')
    .or(`and(user_id_1.eq.${userId},user_id_2.eq.${hostId}),and(user_id_1.eq.${hostId},user_id_2.eq.${userId})`)
    .maybeSingle();
  if (findErr) throw findErr;
  if ((existing as any)?.id) return (existing as any).id as string;

  const row: Record<string, any> = { user_id_1: userId, user_id_2: hostId, match_type: 'cold', status: 'matched' };
  if (listingId) row.listing_id = listingId;
  const { data: created, error } = await supabase.from('matches').insert(row).select('id').single();
  if (error) throw error;
  return (created as any).id as string;
}
