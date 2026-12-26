/**
 * Groups features (Errol, Dec 7 2026): web group swiping, group apartment suggestions, group showings, host group invites.
 * Showings (draft 96) and group invites (draft 95) go through SECURITY DEFINER RPCs. Until those drafts are applied the RPCs
 * are missing: reads return { available: false } and writes throw a clear "not switched on yet" message.
 */
import { supabase } from '../lib/supabase';
import { listingKindOf } from '../utils/apartmentFit';

export const SHOWINGS_NOT_LIVE_TEXT = 'Booking a showing is not switched on yet. Please check back soon.';
export const GROUP_INVITES_NOT_LIVE_TEXT = 'Inviting groups is not switched on yet. Please check back soon.';

export function isMissingRpc(error: any): boolean {
  const code = String(error?.code ?? '');
  const msg = String(error?.message ?? '');
  return code === 'PGRST202' || code === '42883' || /could not find the function/i.test(msg);
}

/* ---- swiping ---- */
export async function getMyLikedGroupIds(userId: string): Promise<{ liked: Set<string>; mutual: Set<string> }> {
  const { data, error } = await supabase
    .from('group_likes')
    .select('group_id, admin_liked_back, dismissed')
    .eq('user_id', userId);
  if (error) throw new Error(error.message);
  const liked = new Set<string>();
  const mutual = new Set<string>();
  for (const r of data || []) {
    liked.add((r as any).group_id); // dismissed likes stay out of the deck too
    if ((r as any).admin_liked_back && !(r as any).dismissed) mutual.add((r as any).group_id);
  }
  return { liked, mutual };
}

export async function likeGroupServer(userId: string, groupId: string): Promise<void> {
  const { error } = await supabase.from('group_likes').insert({ group_id: groupId, user_id: userId });
  if (error && !/duplicate|unique/i.test(error.message)) throw new Error(error.message);
}

export async function unlikeGroupServer(userId: string, groupId: string): Promise<void> {
  const { error } = await supabase.from('group_likes').delete().eq('group_id', groupId).eq('user_id', userId);
  if (error) throw new Error(error.message);
}

/* ---- apartment suggestions (real data: group_listing_matches + listings + group_apartment_votes) ---- */
export type SuggestedListing = {
  id: string;
  title: string;
  neighborhood: string | null;
  city: string | null;
  rent: number | null;
  bedrooms: number | null;
  roomsAvailable: number | null;
  photo: string | null;
  availableDate: string | null;
  transitScore: number | null;
  walkScore: number | null;
  walkScoreLabel?: string | null;
  transitScoreLabel?: string | null;
  walkScoreMeta?: any;
  amenities: string[];
  matchScore: number | null;
  budgetScore: number | null;
  transitFit: number | null;
  /** match-groups-to-listings v23: share of members (with a commute) whose commute area covers this listing, 0-100; null when commute not counted. */
  commuteScore?: number | null;
  worksForEveryone?: boolean | null;
  membersWithCommute?: number | null;
  /** match-groups-to-listings v24 every-member apartment fit: the LOWEST member's fit (utils/apartmentFit.ts), null when not scored. */
  groupFit?: number | null;
  groupFitWorksForEveryone?: boolean | null;
  groupFitReason?: string | null;
  /** 'whole' | 'room' (utils/apartmentFit listingKindOf). */
  listingKind?: 'whole' | 'room';
  transitInfo?: any;
  coordinates?: any;
  source: 'match' | 'fit' | 'shortlist';
};
export type VoteValue = 'yes' | 'maybe' | 'no';
export type VoteTally = { yes: number; maybe: number; no: number; mine: VoteValue | null };

const LISTING_COLS = 'id, host_id, title, neighborhood, city, rent, price, bedrooms, room_type, listing_type, rooms_available, photos, available_date, transit_score, walk_score, walk_score_label, transit_score_label, walkscore_meta, amenities, is_active, is_rented, is_paused, transit_info, coordinates';

function toSuggested(l: any, m?: any, sourceOverride?: 'match' | 'fit' | 'shortlist'): SuggestedListing {
  const sb = m?.score_breakdown || {};
  return {
    id: l.id,
    title: l.title || 'Listing',
    neighborhood: l.neighborhood ?? null,
    city: l.city ?? null,
    rent: l.rent ?? l.price ?? null,
    bedrooms: l.bedrooms ?? null,
    roomsAvailable: l.rooms_available ?? null,
    photo: Array.isArray(l.photos) && l.photos.length ? l.photos[0] : null,
    availableDate: l.available_date ?? null,
    transitScore: l.transit_score ?? null,
    walkScore: l.walk_score ?? null,
    walkScoreLabel: l.walk_score_label ?? null,
    transitScoreLabel: l.transit_score_label ?? null,
    walkScoreMeta: l.walkscore_meta ?? null,
    amenities: Array.isArray(l.amenities) ? l.amenities : [],
    matchScore: m?.match_score ?? null,
    budgetScore: typeof sb.budgetScore === 'number' ? sb.budgetScore : null,
    transitFit: typeof sb.transitScore === 'number' ? sb.transitScore : null,
    commuteScore: typeof sb.commuteScore === 'number' ? sb.commuteScore : null,
    worksForEveryone: typeof sb.worksForEveryone === 'boolean' ? sb.worksForEveryone : null,
    membersWithCommute: typeof sb.membersWithCommute === 'number' ? sb.membersWithCommute : null,
    groupFit: null,
    groupFitWorksForEveryone: null,
    groupFitReason: null,
    listingKind: listingKindOf({ roomType: l.room_type, listingType: l.listing_type }),
    transitInfo: l.transit_info ?? undefined,
    coordinates: l.coordinates ?? undefined,
    source: sourceOverride ?? (m ? 'match' : 'fit'),
  };
}

export async function getGroupApartmentSuggestions(group: { id: string; city?: string | null; budget_max?: number | null; member_count?: number }): Promise<SuggestedListing[]> {
  const { data: matches, error } = await supabase
    .from('group_listing_matches')
    .select('listing_id, match_score, score_breakdown, created_at')
    .eq('group_id', group.id)
    .order('match_score', { ascending: false })
    .limit(30);
  if (error) throw new Error(error.message);
  const ids = (matches || []).map((m: any) => m.listing_id);
  // Never suggest a listing owned by a member of this group (a host with a roommate profile, draft 191).
  const { data: memberRows } = await supabase.from('group_members').select('user_id').eq('group_id', group.id).eq('status', 'active');
  const memberHostIds = new Set<string>((memberRows || []).map((r: any) => String(r.user_id)));
  let out: SuggestedListing[] = [];
  if (ids.length) {
    const { data: ls, error: le } = await supabase.from('listings').select(LISTING_COLS).in('id', ids);
    if (le) throw new Error(le.message);
    const byId = new Map((ls || []).map((l: any) => [l.id, l]));
    out = (matches || [])
      .map((m: any) => ({ m, l: byId.get(m.listing_id) }))
      .filter((x: any) => x.l && x.l.is_active && !x.l.is_rented && !x.l.is_paused && !memberHostIds.has(String(x.l.host_id)))
      .map((x: any) => toSuggested(x.l, x.m));
  }
  if (out.length < 6) {
    // Fill with live listings that fit the group's size and budget (no score shown for these).
    const size = Math.max(1, group.member_count || 1);
    let q = supabase.from('listings').select(LISTING_COLS)
      .eq('is_active', true).or('is_rented.is.null,is_rented.eq.false').or('is_paused.is.null,is_paused.eq.false')
      .gte('bedrooms', size)
      .order('created_at', { ascending: false })
      .limit(12);
    if (group.city) q = q.eq('city', group.city);
    if (group.budget_max) q = q.lte('rent', group.budget_max * size);
    const { data: fits } = await q;
    const have = new Set(out.map((s) => s.id));
    for (const l of fits || []) if (!have.has((l as any).id) && !memberHostIds.has(String((l as any).host_id))) out.push(toSuggested(l));
  }
  // Always include live listings shortlisted ('yes' vote) by group members, even if outside automated matches/fill filters.
  const { data: yesVotes, error: voteErr } = await supabase
    .from('group_apartment_votes')
    .select('listing_id')
    .eq('group_id', group.id)
    .eq('vote', 'yes');
  if (voteErr) throw new Error(voteErr.message);
  const existingIds = new Set(out.map((s) => s.id));
  const extraIds = Array.from(new Set((yesVotes || []).map((v: any) => String(v.listing_id)).filter((id) => id && !existingIds.has(id))));
  if (extraIds.length) {
    const { data: votedListings, error: vErr } = await supabase.from('listings').select(LISTING_COLS).in('id', extraIds);
    if (vErr) throw new Error(vErr.message);
    for (const l of votedListings || []) {
      if ((l as any).is_active && !(l as any).is_rented && !(l as any).is_paused && !memberHostIds.has(String((l as any).host_id))) {
        out.push(toSuggested(l, undefined, 'shortlist'));
      }
    }
  }
  return attachGroupFit(group.id, out);
}

/** Every-member apartment fit (draft 137 group_listing_fit, written by match-groups-to-listings v24; members-only RLS). */
export async function attachGroupFit(groupId: string, out: SuggestedListing[]): Promise<SuggestedListing[]> {
  if (!out.length) return out;
  try {
    const { data, error } = await supabase.from('group_listing_fit')
      .select('listing_id, fit_score, works_for_everyone, reason')
      .eq('group_id', groupId).in('listing_id', out.map((x) => x.id));
    if (error || !data) return out; // table missing (draft 137 not applied) or no access: show the v23 card unchanged
    const byId = new Map((data as any[]).map((r) => [r.listing_id, r]));
    return out.map((x) => {
      const r = byId.get(x.id);
      return r && x.listingKind !== 'room'
        ? { ...x, groupFit: typeof r.fit_score === 'number' ? r.fit_score : null, groupFitWorksForEveryone: !!r.works_for_everyone, groupFitReason: r.reason ?? null }
        : x;
    });
  } catch { return out; }
}

export async function refreshGroupMatches(groupId: string): Promise<number> {
  const { data, error } = await supabase.functions.invoke('match-groups-to-listings', { body: { groupId } });
  if (error) throw new Error(error.message || 'Could not refresh matches');
  return Number((data as any)?.matched ?? 0);
}

export async function getGroupVotes(groupId: string, userId: string): Promise<Record<string, VoteTally>> {
  const { data, error } = await supabase.from('group_apartment_votes').select('listing_id, user_id, vote').eq('group_id', groupId);
  if (error) throw new Error(error.message);
  const t: Record<string, VoteTally> = {};
  for (const v of data || []) {
    const r: any = v;
    const k = (t[r.listing_id] ||= { yes: 0, maybe: 0, no: 0, mine: null });
    if (r.vote === 'yes' || r.vote === 'maybe' || r.vote === 'no') k[r.vote as VoteValue]++;
    if (r.user_id === userId) k.mine = r.vote;
  }
  return t;
}

/**
 * Pass 19: the GROUP shortlist = every listing any member of the group marked "yes" (aggregated by group_id,
 * the same rule /WebMyGroup uses: votes[id].yes > 0). `mine` tracks whether the viewer added it themselves.
 */
export function groupShortlistFromTallies(tallies: Record<string, VoteTally>): { group: Set<string>; mine: Set<string> } {
  const group = new Set<string>();
  const mine = new Set<string>();
  for (const [lid, t] of Object.entries(tallies || {})) {
    if ((t?.yes ?? 0) > 0 || t?.mine === 'yes') group.add(lid);
    if (t?.mine === 'yes') mine.add(lid);
  }
  return { group, mine };
}

/** "1 place shortlisted with your group" / "2 places shortlisted with your group". */
export function groupShortlistCountLabel(n: number): string {
  return `${n} place${n === 1 ? '' : 's'} shortlisted with your group`;
}

export async function setGroupVote(groupId: string, listingId: string, userId: string, vote: VoteValue | null): Promise<void> {
  if (!vote) {
    const { error } = await supabase.from('group_apartment_votes').delete().eq('group_id', groupId).eq('listing_id', listingId).eq('user_id', userId);
    if (error) throw new Error(error.message);
    return;
  }
  const { error } = await supabase
    .from('group_apartment_votes')
    .upsert({ group_id: groupId, listing_id: listingId, user_id: userId, vote }, { onConflict: 'group_id,listing_id,user_id' });
  if (error) throw new Error(error.message);
}

/* ---- showings (draft 96) ---- */
export type GroupShowing = {
  id: string; listingId: string; listingTitle: string | null; neighborhood: string | null; rent: number | null; listingPhoto: string | null;
  status: 'requested' | 'confirmed' | 'declined' | 'cancelled'; proposedTimes: string[]; confirmedTime: string | null;
  note: string | null; hostNote: string | null; requestedByMe: boolean; createdAt: string;
};
export type HostShowing = {
  id: string; listingId: string; listingTitle: string | null; groupId: string; groupName: string; groupSize: number;
  status: GroupShowing['status']; proposedTimes: string[]; confirmedTime: string | null; note: string | null; hostNote: string | null; createdAt: string;
};

export async function requestGroupShowing(groupId: string, listingId: string, timesIso: string[], note?: string) {
  const { data, error } = await supabase.rpc('request_group_showing', {
    p_group_id: groupId, p_listing_id: listingId, p_times: timesIso, p_note: note && note.trim() ? note.trim() : null,
  });
  if (error) { if (isMissingRpc(error)) throw new Error(SHOWINGS_NOT_LIVE_TEXT); throw new Error(error.message); }
  return data as any;
}

export async function listGroupShowings(groupId: string): Promise<{ available: boolean; rows: GroupShowing[] }> {
  const { data, error } = await supabase.rpc('list_group_showings', { p_group_id: groupId });
  if (error) { if (isMissingRpc(error)) return { available: false, rows: [] }; throw new Error(error.message); }
  return {
    available: true,
    rows: (Array.isArray(data) ? data : []).map((r: any) => ({
      id: r.id, listingId: r.listing_id, listingTitle: r.listing_title, neighborhood: r.neighborhood, rent: r.rent, listingPhoto: r.listing_photo,
      status: r.status, proposedTimes: r.proposed_times || [], confirmedTime: r.confirmed_time, note: r.note, hostNote: r.host_note,
      requestedByMe: !!r.requested_by_me, createdAt: r.created_at,
    })),
  };
}

export async function listHostShowings(): Promise<{ available: boolean; rows: HostShowing[] }> {
  const { data, error } = await supabase.rpc('list_host_showings');
  if (error) { if (isMissingRpc(error)) return { available: false, rows: [] }; throw new Error(error.message); }
  return {
    available: true,
    rows: (Array.isArray(data) ? data : []).map((r: any) => ({
      id: r.id, listingId: r.listing_id, listingTitle: r.listing_title, groupId: r.group_id, groupName: r.group_name, groupSize: r.group_size,
      status: r.status, proposedTimes: r.proposed_times || [], confirmedTime: r.confirmed_time, note: r.note, hostNote: r.host_note, createdAt: r.created_at,
    })),
  };
}

export async function respondGroupShowing(id: string, timeIso: string | null, hostNote?: string) {
  const { data, error } = await supabase.rpc('respond_group_showing', { p_showing_id: id, p_time: timeIso, p_host_note: hostNote?.trim() || null });
  if (error) { if (isMissingRpc(error)) throw new Error(SHOWINGS_NOT_LIVE_TEXT); throw new Error(error.message); }
  return data as any;
}

export async function cancelGroupShowing(id: string) {
  const { data, error } = await supabase.rpc('cancel_group_showing', { p_showing_id: id });
  if (error) { if (isMissingRpc(error)) throw new Error(SHOWINGS_NOT_LIVE_TEXT); throw new Error(error.message); }
  return data as any;
}

/* ---- host group invites (draft 95, needs draft 91) ---- */
export type GroupInviteRow = {
  id: string; direction: 'sent' | 'received'; status: 'pending' | 'sent' | 'accepted' | 'declined' | 'expired'; note: string | null;
  createdAt: string; expiresAt: string; groupId: string; groupName: string; groupSize: number;
  listingId: string; listingTitle: string | null; neighborhood: string | null; rent: number | null; bedrooms: number | null;
  listingPhoto: string | null; canRespond: boolean; inquiryGroupId: string | null;
};

export async function sendGroupInvite(groupId: string, listingId: string, note?: string): Promise<{ remaining: number; monthlyLimit: number }> {
  const { data, error } = await supabase.rpc('send_host_group_invite', { p_group_id: groupId, p_listing_id: listingId, p_note: note && note.trim() ? note.trim() : null });
  if (error) { if (isMissingRpc(error)) throw new Error(GROUP_INVITES_NOT_LIVE_TEXT); throw new Error(error.message || 'Could not send the invite.'); }
  const d: any = data || {};
  return { remaining: Number(d.remaining ?? 0), monthlyLimit: Number(d.monthly_limit ?? 0) };
}

export async function respondToGroupInvite(inviteId: string, accept: boolean): Promise<{ status: string; inquiryGroupId: string | null }> {
  const { data, error } = await supabase.rpc('respond_to_host_group_invite', { p_invite_id: inviteId, p_accept: accept });
  if (error) { if (isMissingRpc(error)) throw new Error(GROUP_INVITES_NOT_LIVE_TEXT); throw new Error(error.message || 'Could not answer the invite.'); }
  const d: any = data || {};
  return { status: String(d.status ?? ''), inquiryGroupId: d.inquiry_group_id ?? null };
}

export async function listMyGroupInvites(): Promise<{ available: boolean; rows: GroupInviteRow[] }> {
  const { data, error } = await supabase.rpc('list_my_host_group_invites');
  if (error) { if (isMissingRpc(error)) return { available: false, rows: [] }; throw new Error(error.message); }
  return {
    available: true,
    rows: (Array.isArray(data) ? data : []).map((r: any) => ({
      id: r.id, direction: r.direction, status: r.status, note: r.note, createdAt: r.created_at, expiresAt: r.expires_at,
      groupId: r.group_id, groupName: r.group_name, groupSize: r.group_size, listingId: r.listing_id, listingTitle: r.listing_title,
      neighborhood: r.neighborhood, rent: r.rent, bedrooms: r.bedrooms, listingPhoto: r.listing_photo,
      canRespond: !!r.can_respond, inquiryGroupId: r.inquiry_group_id ?? null,
    })),
  };
}

/* ---- time helpers for the showing picker (America/New_York shown to users) ---- */
export function fmtShowingTime(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleString('en-US', { timeZone: 'America/New_York', weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' ET';
}

/** "2026-12-10" + "18:30" (New York wall clock) -> ISO UTC string, or null when invalid. */
export function nyLocalToIso(date: string, time: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return null;
  const [y, mo, d] = date.split('-').map(Number);
  const [h, mi] = time.split(':').map(Number);
  // Find the UTC instant whose New York wall clock equals the input (handles DST).
  let guess = Date.UTC(y, mo - 1, d, h + 5, mi);
  for (let i = 0; i < 3; i++) {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
      .formatToParts(new Date(guess)).reduce((a: any, p) => { a[p.type] = p.value; return a; }, {});
    const wall = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute);
    const want = Date.UTC(y, mo - 1, d, h, mi);
    if (wall === want) break;
    guess += want - wall;
  }
  return new Date(guess).toISOString();
}
