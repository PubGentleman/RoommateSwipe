/**
 * Mirrors private.host_group_liked_listing().
 * A group liked a listing when at least one active renter member voted Yes for that exact listing
 * in group_apartment_votes (the group's Shortlist) and Yes votes outnumber No votes.
 */
export interface GroupVote {
  group_id: string;
  listing_id: string;
  user_id: string;
  vote: string;
}

export interface GroupVoteMember {
  group_id: string;
  user_id: string;
  status: string | null;
  is_host?: boolean | null;
  unavailable?: boolean;
}

export function groupLikedListing(
  groupId: string,
  listingId: string,
  hostId: string,
  votes: readonly GroupVote[],
  members: readonly GroupVoteMember[],
): boolean {
  const active = new Set(
    members
      .filter((m) => m.group_id === groupId && m.status === 'active' && !m.is_host && !m.unavailable && m.user_id !== hostId)
      .map((m) => m.user_id),
  );
  // public.group_apartment_votes is unique per (group_id, listing_id, user_id).
  const relevant = votes.filter((v) => v.group_id === groupId && v.listing_id === listingId && active.has(v.user_id));
  const yes = relevant.filter((v) => v.vote === 'yes').length;
  const no = relevant.filter((v) => v.vote === 'no').length;
  return yes > 0 && yes > no;
}
