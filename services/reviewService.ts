import { supabase } from '../lib/supabase';
import { shouldLoadMockData } from '../utils/dataUtils';
import { withTimeout } from '../utils/asyncHelpers';

export interface PropertyReview {
  id: string;
  listing_id: string;
  reviewer_id: string;
  rating: number;
  review_text: string | null;
  tags: string[];
  host_reply: string | null;
  host_replied_at: string | null;
  helpful_count: number;
  created_at: string;
  updated_at: string;
  reviewer_name?: string;
  reviewer_photo?: string;
}

export interface HostReview {
  id: string;
  host_id: string;
  reviewer_id: string;
  rating: number;
  review_text: string | null;
  tags: string[];
  host_reply: string | null;
  host_replied_at: string | null;
  helpful_count: number;
  created_at: string;
  updated_at: string;
  reviewer_name?: string;
  reviewer_photo?: string;
}

export interface ReviewSummary {
  averageRating: number | null;
  reviewCount: number;
  starBreakdown: Record<number, number>;
}

export interface RenterReview {
  id: string;
  renter_id: string;
  reviewer_id: string;
  booking_id: string | null;
  match_id: string | null;
  rating: number;
  review_text: string | null;
  tags: string[];
  status: string;
  renter_reply: string | null;
  renter_replied_at: string | null;
  helpful_count: number;
  created_at: string;
  updated_at: string;
  reviewer_name?: string;
  reviewer_photo?: string;
}

const REVIEW_TAGS = [
  'Clean',
  'Responsive host',
  'Great location',
  'Noisy',
  'Maintenance issues',
  'Good value',
  'Pet friendly',
  'Quiet building',
] as const;

const HOST_REVIEW_TAGS = [
  'Responsive',
  'Professional',
  'Transparent',
  'Helpful',
  'Trustworthy',
  'Knowledgeable',
  'Slow to respond',
  'Disorganized',
  'Flexible',
  'Great communicator',
] as const;

const RENTER_REVIEW_TAGS = [
  'Respectful', 'Clean', 'Communicative', 'Punctual', 'Honest',
  'Reliable', 'Friendly', 'Quiet',
  'Messy', 'Unresponsive', 'Late payments', 'Noisy', 'Difficult',
] as const;

export type ReviewTag = typeof REVIEW_TAGS[number];
export type HostReviewTag = typeof HOST_REVIEW_TAGS[number];
export type RenterReviewTag = typeof RENTER_REVIEW_TAGS[number];
export { REVIEW_TAGS, HOST_REVIEW_TAGS, RENTER_REVIEW_TAGS };

function getMockPropertyReviews(listingId: string): PropertyReview[] {
  return [
    {
      id: `pr-${listingId}-1`,
      listing_id: listingId,
      reviewer_id: '1',
      rating: 5,
      review_text: 'Perfect apartment! Exactly as described in the listing. The natural light is amazing and the kitchen appliances are all brand new. Loved every minute of living here.',
      tags: ['Clean', 'Great location', 'Good value'],
      host_reply: 'So glad you enjoyed it! You were a wonderful tenant.',
      host_replied_at: new Date(Date.now() - 1000 * 60 * 60 * 24 * 5).toISOString(),
      helpful_count: 11,
      created_at: new Date(Date.now() - 1000 * 60 * 60 * 24 * 10).toISOString(),
      updated_at: new Date(Date.now() - 1000 * 60 * 60 * 24 * 10).toISOString(),
      reviewer_name: 'Sarah Johnson',
      reviewer_photo: 'https://picsum.photos/100/100?random=1',
    },
    {
      id: `pr-${listingId}-2`,
      listing_id: listingId,
      reviewer_id: '2',
      rating: 4,
      review_text: 'Great place in an awesome neighborhood. Close to subway and lots of restaurants. Only downside was occasional noise from the street on weekends, but nothing major.',
      tags: ['Great location', 'Quiet building', 'Responsive host'],
      host_reply: null,
      host_replied_at: null,
      helpful_count: 6,
      created_at: new Date(Date.now() - 1000 * 60 * 60 * 24 * 25).toISOString(),
      updated_at: new Date(Date.now() - 1000 * 60 * 60 * 24 * 25).toISOString(),
      reviewer_name: 'Michael Chen',
      reviewer_photo: 'https://picsum.photos/100/100?random=2',
    },
    {
      id: `pr-${listingId}-3`,
      listing_id: listingId,
      reviewer_id: '3',
      rating: 5,
      review_text: 'My cat and I loved this place! The host was super pet-friendly and the building has a nice courtyard. Laundry in the building was a huge plus.',
      tags: ['Pet friendly', 'Clean', 'Responsive host'],
      host_reply: 'Thanks Emily! Hope you and your cat are doing well.',
      host_replied_at: new Date(Date.now() - 1000 * 60 * 60 * 24 * 35).toISOString(),
      helpful_count: 9,
      created_at: new Date(Date.now() - 1000 * 60 * 60 * 24 * 38).toISOString(),
      updated_at: new Date(Date.now() - 1000 * 60 * 60 * 24 * 38).toISOString(),
      reviewer_name: 'Emily Rodriguez',
      reviewer_photo: 'https://picsum.photos/100/100?random=3',
    },
    {
      id: `pr-${listingId}-4`,
      listing_id: listingId,
      reviewer_id: '4',
      rating: 4,
      review_text: 'Solid apartment with good value for the neighborhood. The host responded quickly to maintenance requests. Would recommend to anyone looking in the area.',
      tags: ['Good value', 'Responsive host'],
      host_reply: null,
      host_replied_at: null,
      helpful_count: 4,
      created_at: new Date(Date.now() - 1000 * 60 * 60 * 24 * 50).toISOString(),
      updated_at: new Date(Date.now() - 1000 * 60 * 60 * 24 * 50).toISOString(),
      reviewer_name: 'Bob Anderson',
      reviewer_photo: 'https://picsum.photos/100/100?random=4',
    },
  ];
}

export interface ReviewFetchResult<T> {
  data: T[];
  /** Error message when the read failed or timed out; null on success (including a genuinely empty list). */
  error: string | null;
}

/** Same read as getReviewsForListing, but reports failures/timeouts instead of returning [] (for Retry UI). */
export async function getReviewsForListingResult(listingId: string): Promise<ReviewFetchResult<PropertyReview>> {
  try {
    const { data, error } = await withTimeout(
      supabase
        .from('property_reviews')
        .select('*')
        .eq('listing_id', listingId)
        .order('created_at', { ascending: false }),
      5000,
      'getReviewsForListing'
    );

    if (error) throw error;
    if (data && data.length > 0) return { data, error: null };
    if (shouldLoadMockData()) return { data: getMockPropertyReviews(listingId), error: null };
    return { data: [], error: null };
  } catch (e: any) {
    if (shouldLoadMockData()) return { data: getMockPropertyReviews(listingId), error: null };
    return { data: [], error: e?.message || 'Could not load reviews' };
  }
}

export async function getReviewsForListing(listingId: string): Promise<PropertyReview[]> {
  return (await getReviewsForListingResult(listingId)).data;
}

export async function getReviewSummary(listingId: string): Promise<ReviewSummary> {
  const reviews = await getReviewsForListing(listingId);
  return summarizeReviews(reviews);
}

export async function submitReview(params: {
  listingId: string;
  reviewerId: string;
  rating: number;
  reviewText?: string;
  tags?: string[];
}): Promise<{ success: boolean; error?: string }> {
  try {
    const eligibility = await checkReviewEligibility(params.reviewerId, params.listingId);
    if (!eligibility.eligible) {
      return {
        success: false,
        error: 'You can only review a listing after a confirmed stay or showing.',
      };
    }

    const { error } = await supabase.from('property_reviews').insert({
      listing_id: params.listingId,
      reviewer_id: params.reviewerId,
      rating: params.rating,
      review_text: params.reviewText || null,
      tags: params.tags || [],
    });

    if (error) {
      if (error.code === '23505') {
        return { success: false, error: 'You have already reviewed this listing.' };
      }
      throw error;
    }

    await recalculateRating(params.listingId);
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to submit review' };
  }
}

export async function checkReviewEligibility(
  userId: string,
  listingId: string
): Promise<{ eligible: boolean; reason: 'booking' | 'showing' | 'none' }> {
  try {
    const { data: booking } = await supabase
      .from('bookings')
      .select('id')
      .eq('renter_id', userId)
      .eq('listing_id', listingId)
      .eq('status', 'confirmed')
      .limit(1)
      .maybeSingle();

    if (booking) {
      return { eligible: true, reason: 'booking' };
    }

    const { data: matchIds } = await supabase
      .from('matches')
      .select('id')
      .or(`user_id_1.eq.${userId},user_id_2.eq.${userId}`);

    if (matchIds && matchIds.length > 0) {
      const ids = matchIds.map((m: any) => m.id);
      const { data: visitMessages } = await supabase
        .from('messages')
        .select('id, metadata')
        .in('match_id', ids)
        .eq('message_type', 'visit_request');

      const hasConfirmedVisit = (visitMessages || []).some(
        (msg: any) =>
          msg.metadata?.status === 'confirmed' &&
          msg.metadata?.listing_id === listingId
      );

      if (hasConfirmedVisit) {
        return { eligible: true, reason: 'showing' };
      }
    }

    return { eligible: false, reason: 'none' };
  } catch (e) {
    console.warn('[ReviewService] checkReviewEligibility error:', e);
    return { eligible: false, reason: 'none' };
  }
}

export async function submitHostReply(reviewId: string, replyText: string): Promise<{ success: boolean; error?: string }> {
  try {
    const { error } = await supabase
      .from('property_reviews')
      .update({
        host_reply: replyText,
        host_replied_at: new Date().toISOString(),
      })
      .eq('id', reviewId);

    if (error) throw error;
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to submit reply' };
  }
}

export async function incrementHelpful(reviewId: string): Promise<void> {
  try {
    await supabase.rpc('increment_helpful_count', { review_id: reviewId });
  } catch (err) {
    console.warn('Failed to increment helpful count:', err);
  }
}

async function recalculateRating(listingId: string): Promise<void> {
  try {
    const { data: reviews } = await supabase
      .from('property_reviews')
      .select('rating')
      .eq('listing_id', listingId);

    if (!reviews || reviews.length === 0) return;

    const avg = reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length;

    await supabase
      .from('listings')
      .update({
        average_rating: Math.round(avg * 10) / 10,
        review_count: reviews.length,
      })
      .eq('id', listingId);
  } catch {}
}

function getMockHostReviews(hostId: string): HostReview[] {
  const allMockReviews: HostReview[] = [
    {
      id: 'hr-1',
      host_id: hostId,
      reviewer_id: '1',
      rating: 5,
      review_text: 'Amazing host! Very responsive and transparent about everything. Made the whole process smooth and stress-free. Highly recommend to anyone looking for a great place.',
      tags: ['Responsive', 'Professional', 'Transparent'],
      host_reply: 'Thank you so much, Sarah! It was a pleasure working with you.',
      host_replied_at: new Date(Date.now() - 1000 * 60 * 60 * 24 * 3).toISOString(),
      helpful_count: 8,
      created_at: new Date(Date.now() - 1000 * 60 * 60 * 24 * 7).toISOString(),
      updated_at: new Date(Date.now() - 1000 * 60 * 60 * 24 * 7).toISOString(),
      reviewer_name: 'Sarah Johnson',
      reviewer_photo: 'https://picsum.photos/100/100?random=1',
    },
    {
      id: 'hr-2',
      host_id: hostId,
      reviewer_id: '2',
      rating: 4,
      review_text: 'Great communication throughout the process. The listing was exactly as described. Only minor issue was a slight delay in getting the keys, but otherwise a great experience.',
      tags: ['Great communicator', 'Helpful', 'Trustworthy'],
      host_reply: null,
      host_replied_at: null,
      helpful_count: 5,
      created_at: new Date(Date.now() - 1000 * 60 * 60 * 24 * 14).toISOString(),
      updated_at: new Date(Date.now() - 1000 * 60 * 60 * 24 * 14).toISOString(),
      reviewer_name: 'Michael Chen',
      reviewer_photo: 'https://picsum.photos/100/100?random=2',
    },
    {
      id: 'hr-3',
      host_id: hostId,
      reviewer_id: '3',
      rating: 5,
      review_text: 'Such a professional and knowledgeable host. Answered all my questions about the neighborhood and helped me feel at home right away. Would definitely rent from them again.',
      tags: ['Knowledgeable', 'Professional', 'Helpful'],
      host_reply: 'Thanks Emily! Glad I could help you settle in.',
      host_replied_at: new Date(Date.now() - 1000 * 60 * 60 * 24 * 20).toISOString(),
      helpful_count: 12,
      created_at: new Date(Date.now() - 1000 * 60 * 60 * 24 * 21).toISOString(),
      updated_at: new Date(Date.now() - 1000 * 60 * 60 * 24 * 21).toISOString(),
      reviewer_name: 'Emily Rodriguez',
      reviewer_photo: 'https://picsum.photos/100/100?random=3',
    },
    {
      id: 'hr-4',
      host_id: hostId,
      reviewer_id: '5',
      rating: 4,
      review_text: 'Very flexible with scheduling viewings and honest about the apartment condition. The move-in process was straightforward. Good host overall.',
      tags: ['Flexible', 'Transparent', 'Responsive'],
      host_reply: null,
      host_replied_at: null,
      helpful_count: 3,
      created_at: new Date(Date.now() - 1000 * 60 * 60 * 24 * 30).toISOString(),
      updated_at: new Date(Date.now() - 1000 * 60 * 60 * 24 * 30).toISOString(),
      reviewer_name: 'Jessica Park',
      reviewer_photo: 'https://picsum.photos/100/100?random=5',
    },
    {
      id: 'hr-5',
      host_id: hostId,
      reviewer_id: '4',
      rating: 5,
      review_text: 'Best landlord experience I have had in NYC. Quick to fix any issues, always reachable, and genuinely cares about tenants. The apartment was spotless on move-in day.',
      tags: ['Responsive', 'Trustworthy', 'Great communicator'],
      host_reply: 'Really appreciate that, Bob! Happy to have you as a tenant.',
      host_replied_at: new Date(Date.now() - 1000 * 60 * 60 * 24 * 40).toISOString(),
      helpful_count: 15,
      created_at: new Date(Date.now() - 1000 * 60 * 60 * 24 * 42).toISOString(),
      updated_at: new Date(Date.now() - 1000 * 60 * 60 * 24 * 42).toISOString(),
      reviewer_name: 'Bob Anderson',
      reviewer_photo: 'https://picsum.photos/100/100?random=4',
    },
    {
      id: 'hr-6',
      host_id: hostId,
      reviewer_id: '6',
      rating: 3,
      review_text: 'Decent host but was sometimes slow to respond to maintenance requests. The apartment itself was nice though, and the lease terms were fair.',
      tags: ['Slow to respond', 'Transparent'],
      host_reply: 'Thank you for the feedback, David. Working on improving our response times.',
      host_replied_at: new Date(Date.now() - 1000 * 60 * 60 * 24 * 55).toISOString(),
      helpful_count: 7,
      created_at: new Date(Date.now() - 1000 * 60 * 60 * 24 * 56).toISOString(),
      updated_at: new Date(Date.now() - 1000 * 60 * 60 * 24 * 56).toISOString(),
      reviewer_name: 'David Martinez',
      reviewer_photo: 'https://picsum.photos/100/100?random=6',
    },
    {
      id: 'hr-7',
      host_id: hostId,
      reviewer_id: '7',
      rating: 5,
      review_text: 'Wonderful experience from start to finish. The host was accommodating about my pet and even recommended a nearby dog park. Could not ask for more!',
      tags: ['Helpful', 'Flexible', 'Trustworthy'],
      host_reply: null,
      host_replied_at: null,
      helpful_count: 9,
      created_at: new Date(Date.now() - 1000 * 60 * 60 * 24 * 65).toISOString(),
      updated_at: new Date(Date.now() - 1000 * 60 * 60 * 24 * 65).toISOString(),
      reviewer_name: 'Amanda White',
      reviewer_photo: 'https://picsum.photos/100/100?random=7',
    },
  ];
  return allMockReviews;
}

/** Same read as getHostReviews, but reports failures/timeouts instead of returning [] (for Retry UI). */
export async function getHostReviewsResult(hostId: string): Promise<ReviewFetchResult<HostReview>> {
  try {
    const { data, error } = await withTimeout(
      supabase
        .from('host_reviews')
        .select('*')
        .eq('host_id', hostId)
        .order('created_at', { ascending: false }),
      5000,
      'getHostReviews'
    );

    if (error) throw error;
    if (data && data.length > 0) return { data, error: null };
    if (shouldLoadMockData()) return { data: getMockHostReviews(hostId), error: null };
    return { data: [], error: null };
  } catch (e: any) {
    if (shouldLoadMockData()) return { data: getMockHostReviews(hostId), error: null };
    return { data: [], error: e?.message || 'Could not load reviews' };
  }
}

export async function getHostReviews(hostId: string): Promise<HostReview[]> {
  return (await getHostReviewsResult(hostId)).data;
}

/** Pure summary helper so screens that already fetched reviews avoid a second DB round trip. */
export function summarizeReviews(reviews: readonly { rating: number | null | undefined }[] | null | undefined): ReviewSummary {
  const list = reviews || [];
  const starBreakdown: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  let total = 0;
  // Only reviews with a real numeric rating count toward the average, buckets, and reviewCount.
  let validCount = 0;

  for (const review of list) {
    if (!review || review.rating == null) continue;
    const r = Number(review.rating);
    if (!Number.isFinite(r)) continue;
    const bucket = Math.min(5, Math.max(1, Math.round(r)));
    starBreakdown[bucket] = (starBreakdown[bucket] || 0) + 1;
    total += r;
    validCount += 1;
  }

  return {
    averageRating: validCount > 0 ? total / validCount : null,
    reviewCount: validCount,
    starBreakdown,
  };
}

export async function getHostReviewSummary(hostId: string): Promise<ReviewSummary> {
  const reviews = await getHostReviews(hostId);
  return summarizeReviews(reviews);
}

/** Dashboard variant: `error` is set when the reviews read failed or timed out, so callers keep prior values. */
export async function getHostReviewSummaryResult(
  hostId: string,
): Promise<{ summary: ReviewSummary; error: string | null }> {
  const res = await getHostReviewsResult(hostId);
  return { summary: summarizeReviews(res.data), error: res.error };
}

export async function submitHostReview(params: {
  hostId: string;
  reviewerId: string;
  rating: number;
  reviewText?: string;
  tags?: string[];
}): Promise<{ success: boolean; error?: string }> {
  try {
    const eligibility = await checkHostReviewEligibility(params.reviewerId, params.hostId);
    if (!eligibility.eligible) {
      return {
        success: false,
        error: eligibility.reason === 'self'
          ? 'You cannot review yourself.'
          : 'You can only review a host after an accepted inquiry, confirmed booking, or showing.',
      };
    }

    const { error } = await supabase.from('host_reviews').insert({
      host_id: params.hostId,
      reviewer_id: params.reviewerId,
      rating: params.rating,
      review_text: params.reviewText || null,
      tags: params.tags || [],
    });

    if (error) {
      if (error.code === '23505') {
        return { success: false, error: 'You have already reviewed this host.' };
      }
      throw error;
    }

    await recalculateHostRating(params.hostId);
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to submit review' };
  }
}

export async function checkHostReviewEligibility(
  userId: string,
  hostId: string
): Promise<{ eligible: boolean; reason: 'accepted_inquiry' | 'booking' | 'showing' | 'self' | 'none' }> {
  try {
    if (userId === hostId) {
      return { eligible: false, reason: 'self' };
    }

    const { data: acceptedInquiry } = await supabase
      .from('interest_cards')
      .select('id')
      .eq('sender_id', userId)
      .eq('recipient_id', hostId)
      .eq('status', 'accepted')
      .limit(1)
      .maybeSingle();

    if (acceptedInquiry) {
      return { eligible: true, reason: 'accepted_inquiry' };
    }

    const { data: hostListings } = await supabase
      .from('listings')
      .select('id')
      .eq('host_id', hostId);

    if (hostListings && hostListings.length > 0) {
      const listingIds = hostListings.map(l => l.id);

      const { data: booking } = await supabase
        .from('bookings')
        .select('id')
        .eq('renter_id', userId)
        .in('listing_id', listingIds)
        .eq('status', 'confirmed')
        .limit(1)
        .maybeSingle();

      if (booking) {
        return { eligible: true, reason: 'booking' };
      }
    }

    const { data: matchIds } = await supabase
      .from('matches')
      .select('id')
      .or(`user_id_1.eq.${userId},user_id_2.eq.${userId}`);

    if (matchIds && matchIds.length > 0) {
      const ids = matchIds.map((m: any) => m.id);
      const { data: visitMessages } = await supabase
        .from('messages')
        .select('id, metadata')
        .in('match_id', ids)
        .eq('message_type', 'visit_request');

      const hasConfirmedVisit = (visitMessages || []).some(
        (msg: any) => msg.metadata?.status === 'confirmed'
      );

      if (hasConfirmedVisit) {
        return { eligible: true, reason: 'showing' };
      }
    }

    return { eligible: false, reason: 'none' };
  } catch (e) {
    console.warn('[ReviewService] checkHostReviewEligibility error:', e);
    return { eligible: false, reason: 'none' };
  }
}

export async function submitHostReviewReply(reviewId: string, replyText: string): Promise<{ success: boolean; error?: string }> {
  try {
    const { error } = await supabase
      .from('host_reviews')
      .update({
        host_reply: replyText,
        host_replied_at: new Date().toISOString(),
      })
      .eq('id', reviewId);

    if (error) throw error;
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to submit reply' };
  }
}

export async function incrementHostReviewHelpful(reviewId: string): Promise<void> {
  try {
    await supabase.rpc('increment_host_review_helpful', { review_id: reviewId });
  } catch (err) {
    console.warn('Failed to increment host review helpful count:', err);
  }
}

function getMockRenterReviews(renterId: string): RenterReview[] {
  return [
    {
      id: `rr-${renterId}-1`,
      renter_id: renterId,
      reviewer_id: 'host1',
      booking_id: null,
      match_id: null,
      rating: 5,
      review_text: 'Excellent tenant! Always paid rent on time, kept the apartment spotless, and was very respectful of neighbors. Would happily rent to them again.',
      tags: ['Respectful', 'Clean', 'Punctual', 'Reliable'],
      status: 'published',
      renter_reply: 'Thank you! It was a great experience.',
      renter_replied_at: new Date(Date.now() - 1000 * 60 * 60 * 24 * 8).toISOString(),
      helpful_count: 6,
      created_at: new Date(Date.now() - 1000 * 60 * 60 * 24 * 12).toISOString(),
      updated_at: new Date(Date.now() - 1000 * 60 * 60 * 24 * 12).toISOString(),
      reviewer_name: 'Marcus Thompson',
      reviewer_photo: 'https://picsum.photos/100/100?random=201',
    },
    {
      id: `rr-${renterId}-2`,
      renter_id: renterId,
      reviewer_id: 'host2',
      booking_id: null,
      match_id: null,
      rating: 4,
      review_text: 'Great renter overall. Very communicative and honest. Left the place in good condition at move-out. Minor hiccup with late rent once but was upfront about it.',
      tags: ['Communicative', 'Honest', 'Friendly'],
      status: 'published',
      renter_reply: null,
      renter_replied_at: null,
      helpful_count: 3,
      created_at: new Date(Date.now() - 1000 * 60 * 60 * 24 * 30).toISOString(),
      updated_at: new Date(Date.now() - 1000 * 60 * 60 * 24 * 30).toISOString(),
      reviewer_name: 'Nina Patel',
      reviewer_photo: 'https://picsum.photos/100/100?random=203',
    },
    {
      id: `rr-${renterId}-3`,
      renter_id: renterId,
      reviewer_id: 'agent1',
      booking_id: null,
      match_id: null,
      rating: 5,
      review_text: 'One of the best tenants I have worked with. Very organized with paperwork, flexible with showing times, and a pleasure to work with throughout the process.',
      tags: ['Reliable', 'Punctual', 'Respectful', 'Clean'],
      status: 'published',
      renter_reply: 'Thanks Rachel! You made the process so easy.',
      renter_replied_at: new Date(Date.now() - 1000 * 60 * 60 * 24 * 45).toISOString(),
      helpful_count: 8,
      created_at: new Date(Date.now() - 1000 * 60 * 60 * 24 * 48).toISOString(),
      updated_at: new Date(Date.now() - 1000 * 60 * 60 * 24 * 48).toISOString(),
      reviewer_name: 'Rachel Greene',
      reviewer_photo: 'https://picsum.photos/100/100?random=301',
    },
  ];
}

function buildReviewSummary(reviews: Array<{ rating: number }>): ReviewSummary {
  const starBreakdown: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  let total = 0;
  for (const r of reviews) {
    starBreakdown[r.rating] = (starBreakdown[r.rating] || 0) + 1;
    total += r.rating;
  }
  return {
    averageRating: reviews.length > 0 ? total / reviews.length : null,
    reviewCount: reviews.length,
    starBreakdown,
  };
}

export async function getRenterReviews(
  renterId: string,
  limit: number = 20
): Promise<{ reviews: RenterReview[]; summary: ReviewSummary }> {
  try {
    const { data, error } = await withTimeout(
      supabase
        .from('renter_reviews')
        .select('*')
        .eq('renter_id', renterId)
        .eq('status', 'published')
        .order('created_at', { ascending: false })
        .limit(limit),
      5000,
      'getRenterReviews'
    );

    if (error) throw error;

    const reviews: RenterReview[] = (data || []).map(r => ({
      ...r,
      reviewer_name: r.reviewer_name || undefined,
      reviewer_photo: r.reviewer_photo || undefined,
    }));

    if (reviews.length === 0 && shouldLoadMockData()) {
      const mockReviews = getMockRenterReviews(renterId);
      return { reviews: mockReviews, summary: buildReviewSummary(mockReviews) };
    }

    return { reviews, summary: buildReviewSummary(reviews) };
  } catch {
    if (shouldLoadMockData()) {
      const mockReviews = getMockRenterReviews(renterId);
      return { reviews: mockReviews, summary: buildReviewSummary(mockReviews) };
    }
    return { reviews: [], summary: { averageRating: null, reviewCount: 0, starBreakdown: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } } };
  }
}

export async function submitRenterReview(
  reviewerId: string,
  renterId: string,
  rating: number,
  reviewText: string | null,
  tags: string[],
  bookingId?: string,
  matchId?: string
): Promise<{ success: boolean; error?: string }> {
  const { error } = await supabase.from('renter_reviews').insert({
    reviewer_id: reviewerId,
    renter_id: renterId,
    booking_id: bookingId || null,
    match_id: matchId || null,
    rating,
    review_text: reviewText,
    tags,
  });

  if (error) {
    if (error.code === '23505') return { success: false, error: 'You already reviewed this renter' };
    return { success: false, error: error.message };
  }

  await updateRenterRatingCache(renterId);
  return { success: true };
}

async function updateRenterRatingCache(renterId: string) {
  // Ratings are locked columns; the server recomputes them from the published reviews.
  try {
    await supabase.rpc('recompute_user_ratings', { p_user_id: renterId });
  } catch {}
}

export async function submitRenterReply(
  reviewId: string,
  renterId: string,
  reply: string
): Promise<{ success: boolean; error?: string }> {
  const { error } = await supabase
    .from('renter_reviews')
    .update({
      renter_reply: reply,
      renter_replied_at: new Date().toISOString(),
    })
    .eq('id', reviewId)
    .eq('renter_id', renterId);

  if (error) return { success: false, error: error.message };
  return { success: true };
}

export async function incrementRenterReviewHelpful(reviewId: string): Promise<void> {
  try {
    await supabase.rpc('increment_helpful_count', { review_id: reviewId });
  } catch (err) {
    console.warn('Failed to increment renter review helpful count:', err);
  }
}

export async function reportReview(
  reviewId: string,
  reviewType: 'property' | 'host' | 'renter',
  reporterId: string,
  reason: string,
  details?: string
): Promise<{ success: boolean; error?: string }> {
  const { error } = await supabase.from('review_reports').insert({
    review_id: reviewId,
    review_type: reviewType,
    reporter_id: reporterId,
    reason,
    details,
  });

  if (error) {
    if (error.code === '23505') return { success: false, error: 'You already reported this review' };
    return { success: false, error: error.message };
  }

  const { count } = await supabase
    .from('review_reports')
    .select('id', { count: 'exact', head: true })
    .eq('review_id', reviewId)
    .eq('status', 'pending');

  if (count && count >= 3) {
    const table = reviewType === 'property' ? 'property_reviews'
      : reviewType === 'host' ? 'host_reviews'
      : 'renter_reviews';
    await supabase.from(table).update({ status: 'flagged' }).eq('id', reviewId);
  }

  return { success: true };
}

export async function getReportedReviewIds(
  reporterId: string,
  reviewType: 'property' | 'host' | 'renter',
  reviewIds: string[]
): Promise<Set<string>> {
  if (!reporterId || reviewIds.length === 0) return new Set();
  try {
    const { data, error } = await supabase
      .from('review_reports')
      .select('review_id')
      .eq('reporter_id', reporterId)
      .eq('review_type', reviewType)
      .in('review_id', reviewIds);
    if (error) throw error;
    return new Set((data || []).map((r: any) => r.review_id));
  } catch (e) {
    console.warn('[ReviewService] getReportedReviewIds failed', e);
    return new Set();
  }
}

export async function updateHostReview(
  reviewId: string,
  reviewerId: string,
  updates: { rating?: number; reviewText?: string | null; tags?: string[] }
): Promise<{ success: boolean; error?: string }> {
  try {
    const patch: any = { updated_at: new Date().toISOString() };
    if (typeof updates.rating === 'number') patch.rating = updates.rating;
    if (updates.reviewText !== undefined) patch.review_text = updates.reviewText;
    if (updates.tags !== undefined) patch.tags = updates.tags;

    const { data, error } = await supabase
      .from('host_reviews')
      .update(patch)
      .eq('id', reviewId)
      .eq('reviewer_id', reviewerId)
      .select('host_id')
      .maybeSingle();

    if (error) return { success: false, error: error.message };
    if (data?.host_id) await recalculateHostRating(data.host_id);
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to update review' };
  }
}

export async function deleteHostReview(
  reviewId: string,
  reviewerId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const { data: existing } = await supabase
      .from('host_reviews')
      .select('host_id')
      .eq('id', reviewId)
      .eq('reviewer_id', reviewerId)
      .maybeSingle();

    const { error } = await supabase
      .from('host_reviews')
      .delete()
      .eq('id', reviewId)
      .eq('reviewer_id', reviewerId);

    if (error) return { success: false, error: error.message };
    if (existing?.host_id) await recalculateHostRating(existing.host_id);
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to delete review' };
  }
}

export interface HostReviewWrittenByMe extends HostReview {
  host_name?: string;
}

export async function getHostReviewsWrittenByMe(
  reviewerId: string,
  limit: number = 50
): Promise<HostReviewWrittenByMe[]> {
  try {
    const { data, error } = await withTimeout(
      supabase
        .from('host_reviews')
        .select('*')
        .eq('reviewer_id', reviewerId)
        .order('created_at', { ascending: false })
        .limit(limit),
      5000,
      'getHostReviewsWrittenByMe'
    );
    if (error) throw error;

    const reviews = (data || []) as HostReviewWrittenByMe[];
    if (reviews.length === 0) return [];

    const hostIds = Array.from(new Set(reviews.map((r) => r.host_id)));
    const { data: hosts } = await supabase
      .from('users')
      .select('id, display_name')
      .in('id', hostIds);
    const nameById = new Map<string, string>((hosts || []).map((h: any) => [h.id, h.display_name || 'Host']));

    return reviews.map((r) => ({ ...r, host_name: nameById.get(r.host_id) || 'Host' }));
  } catch (e) {
    console.warn('[ReviewService] getHostReviewsWrittenByMe error:', e);
    return [];
  }
}

export type EligibleHostBasis = 'booking' | 'showing' | 'inquiry';

export interface EligibleHostToReview {
  hostId: string;
  hostName: string;
  listingTitle?: string;
  bookingId?: string;
  basis: EligibleHostBasis;
}

export async function getEligibleHostsToReview(
  renterId: string
): Promise<EligibleHostToReview[]> {
  try {
    const candidates: Array<{
      hostId: string;
      basis: EligibleHostBasis;
      listingId?: string | null;
      listingTitle?: string | null;
      bookingId?: string;
      sortAt: string;
    }> = [];

    const { data: bookings, error: bookingsError } = await supabase
      .from('bookings')
      .select('id, host_id, listing_id, created_at')
      .eq('renter_id', renterId)
      .eq('status', 'confirmed')
      .order('created_at', { ascending: false });
    if (bookingsError) console.warn('[ReviewService] eligible bookings query error:', bookingsError);
    for (const b of (bookings || []) as any[]) {
      if (!b.host_id) continue;
      candidates.push({
        hostId: b.host_id,
        basis: 'booking',
        listingId: b.listing_id,
        bookingId: b.id,
        sortAt: b.created_at || '',
      });
    }

    const { data: inquiries, error: inquiriesError } = await supabase
      .from('interest_cards')
      .select('recipient_id, listing_id, listing_title, responded_at, created_at')
      .eq('sender_id', renterId)
      .eq('status', 'accepted');
    if (inquiriesError) console.warn('[ReviewService] eligible inquiries query error:', inquiriesError);
    for (const ic of (inquiries || []) as any[]) {
      if (!ic.recipient_id) continue;
      candidates.push({
        hostId: ic.recipient_id,
        basis: 'inquiry',
        listingId: ic.listing_id,
        listingTitle: ic.listing_title,
        sortAt: ic.responded_at || ic.created_at || '',
      });
    }

    const { data: matchRows, error: matchesError } = await supabase
      .from('matches')
      .select('id')
      .or(`user_id_1.eq.${renterId},user_id_2.eq.${renterId}`);
    if (matchesError) console.warn('[ReviewService] eligible matches query error:', matchesError);
    const matchIds = (matchRows || []).map((m: any) => m.id);
    let visitListingIds: string[] = [];
    let visitMessages: any[] = [];
    if (matchIds.length > 0) {
      const { data: msgs, error: msgsError } = await supabase
        .from('messages')
        .select('id, metadata, created_at')
        .in('match_id', matchIds)
        .eq('message_type', 'visit_request');
      if (msgsError) console.warn('[ReviewService] eligible visit_request query error:', msgsError);
      visitMessages = (msgs || []).filter(
        (m: any) => m.metadata?.status === 'confirmed' && m.metadata?.listing_id
      );
      visitListingIds = Array.from(
        new Set(visitMessages.map((m: any) => m.metadata.listing_id).filter(Boolean))
      );
    }

    const allListingIds = Array.from(
      new Set([
        ...candidates.map((c) => c.listingId).filter(Boolean) as string[],
        ...visitListingIds,
      ])
    );

    let listingById = new Map<string, { title: string; created_by: string }>();
    if (allListingIds.length > 0) {
      const { data: listings } = await supabase
        .from('listings')
        .select('id, title, created_by:host_id')
        .in('id', allListingIds);
      listingById = new Map(
        (listings || []).map((l: any) => [l.id, { title: l.title, created_by: l.created_by }])
      );
    }

    for (const m of visitMessages) {
      const listingId: string = m.metadata.listing_id;
      const listing = listingById.get(listingId);
      if (!listing?.created_by || listing.created_by === renterId) continue;
      candidates.push({
        hostId: listing.created_by,
        basis: 'showing',
        listingId,
        listingTitle: listing.title,
        sortAt: m.created_at || '',
      });
    }

    if (candidates.length === 0) return [];

    const allHostIds = Array.from(new Set(candidates.map((c) => c.hostId)));
    const { data: existingReviews } = await supabase
      .from('host_reviews')
      .select('host_id')
      .eq('reviewer_id', renterId)
      .in('host_id', allHostIds);
    const reviewedHostIds = new Set((existingReviews || []).map((r: any) => r.host_id));

    const { data: hosts } = await supabase
      .from('users')
      .select('id, display_name')
      .in('id', allHostIds);
    const hostNameById = new Map<string, string>((hosts || []).map((h: any) => [h.id, h.display_name || 'Host']));

    const basisRank: Record<EligibleHostBasis, number> = { booking: 0, showing: 1, inquiry: 2 };
    candidates.sort((a, b) => {
      const r = basisRank[a.basis] - basisRank[b.basis];
      if (r !== 0) return r;
      return (b.sortAt || '').localeCompare(a.sortAt || '');
    });

    const seen = new Set<string>();
    const result: EligibleHostToReview[] = [];
    for (const c of candidates) {
      if (reviewedHostIds.has(c.hostId) || seen.has(c.hostId)) continue;
      seen.add(c.hostId);
      const title =
        c.listingTitle ||
        (c.listingId ? listingById.get(c.listingId)?.title : undefined) ||
        undefined;
      result.push({
        hostId: c.hostId,
        hostName: hostNameById.get(c.hostId) || 'Host',
        listingTitle: title,
        bookingId: c.bookingId,
        basis: c.basis,
      });
    }
    return result;
  } catch (e) {
    console.warn('[ReviewService] getEligibleHostsToReview error:', e);
    return [];
  }
}

export interface RenterReviewWrittenByMe extends RenterReview {
  renter_name?: string;
}

export async function getRenterReviewsWrittenByMe(
  reviewerId: string,
  limit: number = 50
): Promise<RenterReviewWrittenByMe[]> {
  try {
    const { data, error } = await withTimeout(
      supabase
        .from('renter_reviews')
        .select('*')
        .eq('reviewer_id', reviewerId)
        .order('created_at', { ascending: false })
        .limit(limit),
      5000,
      'getRenterReviewsWrittenByMe'
    );
    if (error) throw error;

    const reviews = (data || []) as RenterReviewWrittenByMe[];
    if (reviews.length === 0) return [];

    const renterIds = Array.from(new Set(reviews.map((r) => r.renter_id)));
    const { data: renters } = await supabase
      .from('users')
      .select('id, display_name')
      .in('id', renterIds);
    const nameById = new Map<string, string>((renters || []).map((u: any) => [u.id, u.display_name || 'Renter']));

    return reviews.map((r) => ({ ...r, renter_name: nameById.get(r.renter_id) || 'Renter' }));
  } catch (e) {
    console.warn('[ReviewService] getRenterReviewsWrittenByMe error:', e);
    return [];
  }
}

export interface EligibleRenterToReview {
  renterId: string;
  renterName: string;
  listingTitle?: string;
  bookingId: string;
}

export async function getEligibleRentersToReview(
  hostId: string
): Promise<EligibleRenterToReview[]> {
  try {
    const cutoff = new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString();
    const { data: bookings, error } = await supabase
      .from('bookings')
      .select('id, renter_id, listing_id, created_at')
      .eq('host_id', hostId)
      .eq('status', 'confirmed')
      .lt('created_at', cutoff)
      .order('created_at', { ascending: false });
    if (error) throw error;
    if (!bookings || bookings.length === 0) return [];

    const renterIds = Array.from(new Set(bookings.map((b: any) => b.renter_id).filter(Boolean)));
    if (renterIds.length === 0) return [];

    const { data: existingReviews } = await supabase
      .from('renter_reviews')
      .select('renter_id')
      .eq('reviewer_id', hostId)
      .in('renter_id', renterIds);
    const reviewedRenterIds = new Set((existingReviews || []).map((r: any) => r.renter_id));

    const remainingRenterIds = renterIds.filter((id) => !reviewedRenterIds.has(id));
    if (remainingRenterIds.length === 0) return [];

    const { data: renters } = await supabase
      .from('users')
      .select('id, display_name')
      .in('id', remainingRenterIds);
    const renterNameById = new Map<string, string>((renters || []).map((u: any) => [u.id, u.display_name || 'Renter']));

    const listingIds = Array.from(new Set(bookings.map((b: any) => b.listing_id).filter(Boolean)));
    let listingTitleById = new Map<string, string>();
    if (listingIds.length > 0) {
      const { data: listings } = await supabase
        .from('listings')
        .select('id, title')
        .in('id', listingIds);
      listingTitleById = new Map((listings || []).map((l: any) => [l.id, l.title]));
    }

    const seenRenters = new Set<string>();
    const result: EligibleRenterToReview[] = [];
    for (const b of bookings as any[]) {
      if (!b.renter_id || reviewedRenterIds.has(b.renter_id) || seenRenters.has(b.renter_id)) continue;
      seenRenters.add(b.renter_id);
      result.push({
        renterId: b.renter_id,
        renterName: renterNameById.get(b.renter_id) || 'Renter',
        listingTitle: listingTitleById.get(b.listing_id),
        bookingId: b.id,
      });
    }
    return result;
  } catch (e) {
    console.warn('[ReviewService] getEligibleRentersToReview error:', e);
    return [];
  }
}

async function recalculateHostRating(hostId: string): Promise<void> {
  try {
    await supabase.rpc('recompute_user_ratings', { p_user_id: hostId });
  } catch (err) {
    console.warn('[Reviews] Host rating refresh failed:', err);
  }
}
