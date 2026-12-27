import { supabase } from '../lib/supabase';
import { displayNameOf } from '../utils/displayName';

/**
 * Listing detail data access, written against the live schema:
 *  - matches(user_id_1, user_id_2, match_type, status, listing_id)   (RLS: you must be user_id_1 on insert)
 *  - property_reviews(review_text, reviewer_id -> users)
 *  - users public columns only: display_name (First L.), avatar_url, host_avg_rating
 */

export type ListingReview = { id: string; rating: number; comment: string; author: string; created_at?: string };
export type HostSummary = { id: string; name: string; photo?: string; rating?: number; age?: number | null; hostType?: string | null; role?: string | null };

export async function fetchHostSummary(hostId: string): Promise<HostSummary | null> {
  // Pass 22: anon has no SELECT on users (401). The listing row already carries host_name for signed-out visitors.
  try {
    const { data: sess } = await supabase.auth.getSession();
    if (!sess?.session?.user?.id) return null;
  } catch {
    return null;
  }
  const { data, error } = await supabase
    .from('users')
    .select('id, display_name, avatar_url, host_avg_rating, age, host_type, role')
    .eq('id', hostId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const d: any = data;
  const name = displayNameOf(d, 'Host');
  return { id: d.id, name, photo: d.avatar_url || undefined, rating: d.host_avg_rating != null ? Number(d.host_avg_rating) : undefined, age: d.age ?? null, hostType: d.host_type ?? null, role: d.role ?? null };
}

export async function fetchListingReviews(listingId: string, limit = 6): Promise<ListingReview[]> {
  const { data, error } = await supabase
    .from('property_reviews')
    .select('id, rating, review_text, created_at, reviewer:users!reviewer_id(display_name)')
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
    author: displayNameOf(x.reviewer, 'Renter'),
  }));
}

export async function findListingInquiryMatch(userId: string, hostId: string): Promise<string | null> {
  if (!userId || !hostId || userId === hostId) return null;
  const { data: existing, error: findErr } = await supabase
    .from('matches')
    .select('id')
    .or(`and(user_id_1.eq.${userId},user_id_2.eq.${hostId}),and(user_id_1.eq.${hostId},user_id_2.eq.${userId})`)
    .limit(1)
    .maybeSingle();
  if (findErr) throw findErr;
  return (existing as any)?.id ? String((existing as any).id) : null;
}

/**
 * Find or create the conversation between the signed-in renter and a listing's host.
 * Returns the match id. Throws a real error (never swallowed) if it cannot.
 */
export async function startListingInquiry(userId: string, hostId: string, listingId?: string | null): Promise<string> {
  if (!userId || !hostId) throw new Error('Missing user or host');
  if (userId === hostId) throw new Error('You cannot message your own listing');

  const existingId = await findListingInquiryMatch(userId, hostId);
  if (existingId) return existingId;

  const row: Record<string, any> = { user_id_1: userId, user_id_2: hostId, match_type: 'cold', status: 'matched' };
  if (listingId) row.listing_id = listingId;
  const { data: created, error } = await supabase.from('matches').insert(row).select('id').single();
  if (error) {
    if ((error as any)?.code === '23505') {
      const retryId = await findListingInquiryMatch(userId, hostId);
      if (retryId) return retryId;
    }
    throw error;
  }
  return (created as any).id as string;
}
