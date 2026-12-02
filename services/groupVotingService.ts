import { supabase } from '../lib/supabase';
import { displayNameOf } from '../utils/displayName';

export interface ShortlistItemWithVotes {
  id: string;
  listingId: string;
  listing: any;
  addedBy: string;
  addedByName?: string;
  voteCount: number;
  upvotes: number;
  downvotes: number;
  myVote: number | null;
  voters: Array<{
    userId: string;
    userName: string;
    avatarUrl?: string;
    vote: number;
  }>;
  createdAt: string;
}

/**
 * group_shortlist / group_shortlist_votes reference auth.users (no FK to public.users or listings), so PostgREST
 * embeds like users!added_by or listings!listing_id cannot resolve. Load the rows, then look the people and
 * listings up in two plain queries. Vote totals are computed from the vote rows (never trust a cached counter).
 */
export async function getShortlistWithVotes(
  groupId: string,
  currentUserId: string
): Promise<ShortlistItemWithVotes[]> {
  const { data: items, error } = await supabase
    .from('group_shortlist')
    .select('id, listing_id, added_by, vote_count, created_at, votes:group_shortlist_votes(id, user_id, vote, voted_at)')
    .eq('preformed_group_id', groupId)
    .order('created_at', { ascending: false });

  if (error || !items || items.length === 0) return [];

  const listingIds = [...new Set(items.map((i: any) => i.listing_id).filter(Boolean))];
  const userIds = [...new Set(items.flatMap((i: any) => [i.added_by, ...((i.votes || []).map((v: any) => v.user_id))]).filter(Boolean))];
  const [{ data: listingRows }, { data: userRows }] = await Promise.all([
    listingIds.length
      ? supabase.from('listings')
          .select('id, title, rent, photos, neighborhood, city, state, bedrooms, bathrooms, amenities, transit_info, average_rating, host_badge, available_date, rooms_available')
          .in('id', listingIds)
      : Promise.resolve({ data: [] as any[] }),
    userIds.length
      ? supabase.from('users').select('id, display_name, avatar_url').in('id', userIds)
      : Promise.resolve({ data: [] as any[] }),
  ]);
  const listingById = new Map<string, any>((listingRows || []).map((l: any) => [l.id, l]));
  const userById = new Map<string, any>((userRows || []).map((u: any) => [u.id, u]));

  const mapped = items.map((item: any) => {
    const votes = item.votes || [];
    const upvotes = votes.filter((v: any) => v.vote === 1).length;
    const downvotes = votes.filter((v: any) => v.vote === -1).length;
    const myVoteRecord = votes.find((v: any) => v.user_id === currentUserId);
    const listing = listingById.get(item.listing_id) ? { ...listingById.get(item.listing_id) } : null;
    if (listing && listing.rent !== undefined && listing.price === undefined) {
      listing.price = listing.rent;
    }

    return {
      id: item.id,
      listingId: item.listing_id,
      listing,
      addedBy: item.added_by,
      addedByName: (item.added_by ? displayNameOf(userById.get(item.added_by), '') : '') || undefined,
      voteCount: upvotes - downvotes,
      upvotes,
      downvotes,
      myVote: myVoteRecord?.vote || null,
      voters: votes.map((v: any) => ({
        userId: v.user_id,
        userName: displayNameOf(userById.get(v.user_id), 'Unknown'),
        avatarUrl: userById.get(v.user_id)?.avatar_url,
        vote: v.vote,
      })),
      createdAt: item.created_at,
    };
  });
  return mapped.sort((a, b) => b.voteCount - a.voteCount);
}

/** Votes are plain rows; group_shortlist.vote_count is kept in sync by a DB trigger (drafts/fixes/04), no RPC needed. */
export async function castVote(
  shortlistItemId: string,
  userId: string,
  vote: 1 | -1
): Promise<boolean> {
  const { data: existing, error: selErr } = await supabase
    .from('group_shortlist_votes')
    .select('id, vote')
    .eq('shortlist_item_id', shortlistItemId)
    .eq('user_id', userId)
    .maybeSingle();

  if (selErr) throw new Error(selErr.message);

  if (existing) {
    if (existing.vote === vote) {
      const { error: delErr } = await supabase
        .from('group_shortlist_votes')
        .delete()
        .eq('id', existing.id);
      if (delErr) throw new Error(delErr.message);
    } else {
      const { error: updErr } = await supabase
        .from('group_shortlist_votes')
        .update({ vote, voted_at: new Date().toISOString() })
        .eq('id', existing.id);
      if (updErr) throw new Error(updErr.message);
    }
  } else {
    const { error: insErr } = await supabase
      .from('group_shortlist_votes')
      .insert({
        shortlist_item_id: shortlistItemId,
        user_id: userId,
        vote,
      });
    if (insErr) throw new Error(insErr.message);
  }

  return true;
}
