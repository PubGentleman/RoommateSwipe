/**
 * fixes-1215b: host inbox + inquiry counts.
 *
 * A renter's "Contact host" creates a 1:1 `matches` row (match_type 'cold', listing_id set) with the host, not a
 * listing_inquiry group. The host inbox only read listing_inquiry groups, so hosts saw "No conversations yet".
 * These pure helpers merge both thread kinds and count inquiries per listing. Unit tested in tests/hostInbox1215b.test.ts.
 */

export interface InboxRow {
  matchId: string;
  matchType?: string | null;
  participant?: { id?: string; display_name?: string | null; avatar_url?: string | null; city?: string | null; role?: string | null } | null;
  lastMessage?: string | null;
  lastMessageAt?: string | null;
  unreadCount?: number;
  listingId?: string | null;
  isInquiryThread?: boolean;
  hostId?: string | null;
  /** Set on legacy listing_inquiry group threads: their messages live in group_messages. */
  groupId?: string | null;
}

const ts = (iso?: string | null) => {
  const t = iso ? new Date(iso).getTime() : NaN;
  return Number.isFinite(t) ? t : 0;
};

/**
 * Host inbox = legacy listing_inquiry group threads (getHostConversations shape) + 1:1 match threads
 * (getConversations shape). Newest first, no duplicates.
 */
export function mergeHostInbox(
  hostId: string,
  inquiryGroups: readonly any[] | null | undefined,
  matchConvs: readonly any[] | null | undefined,
  nameOf: (p: any, fallback: string) => string = (p, f) => (p?.display_name || f),
): InboxRow[] {
  const out: InboxRow[] = [];
  const seen = new Set<string>();
  for (const g of inquiryGroups || []) {
    if (!g?.id || seen.has(g.id)) continue;
    seen.add(g.id);
    out.push({
      matchId: g.id,
      matchType: 'inquiry',
      participant: g.participant
        ? { id: g.participant.id, display_name: nameOf(g.participant, 'Renter'), avatar_url: g.participant.avatar_url, city: null, role: g.participant.role ?? null }
        : { id: undefined, display_name: g.name || 'Renter', avatar_url: g.avatar || null, city: g.listingAddress || null },
      lastMessage: g.lastMessage || '',
      lastMessageAt: g.timestamp || null,
      unreadCount: Number(g.unread) || 0,
      listingId: g.listingId || null,
      isInquiryThread: true,
      hostId,
      groupId: String(g.id).replace(/^conv-interest-/, ''),
    });
  }
  for (const c of matchConvs || []) {
    if (!c?.matchId || seen.has(c.matchId)) continue;
    seen.add(c.matchId);
    out.push({
      ...c,
      participant: c.participant
        ? { ...c.participant, display_name: nameOf(c.participant, 'Renter') }
        : c.participant,
      unreadCount: Number(c.unreadCount) || 0,
      listingId: c.listingId || null,
      isInquiryThread: !!c.listingId,
      hostId: c.listingId ? hostId : null,
    });
  }
  return out.sort((a, b) => ts(b.lastMessageAt) - ts(a.lastMessageAt));
}

/**
 * Inquiries per listing: distinct renters who either sent an interest card for the listing or opened a
 * "Contact host" thread (a match with that listing_id). A renter who did both counts once.
 */
export function countListingInquiries(
  hostId: string,
  cards: readonly { listing_id?: string | null; sender_id?: string | null; recipient_id?: string | null; action?: string | null }[] | null | undefined,
  matches: readonly { listing_id?: string | null; user_id_1?: string | null; user_id_2?: string | null }[] | null | undefined,
): Record<string, number> {
  const byListing = new Map<string, Set<string>>();
  const add = (listingId?: string | null, renterId?: string | null, fallback?: string) => {
    if (!listingId) return;
    const who = renterId || fallback;
    if (!who) return;
    if (!byListing.has(listingId)) byListing.set(listingId, new Set());
    byListing.get(listingId)!.add(who);
  };
  // qa12: when the host accepts (likes back) a renter, record_swipe writes the host's REVERSE card with the same listing_id.
  // Those cards are sent BY the host, so counting their sender added the host as an extra "renter" (2 renters -> "3 inquiries",
  // 3 / 2 views = 150%). Only cards sent TO the host (by a renter) are inquiries; passes are not inquiries either.
  (cards || []).forEach((c, i) => {
    if (!c) return;
    if (c.sender_id && c.sender_id === hostId) return;
    if (c.recipient_id && c.recipient_id !== hostId) return;
    if (c.action === 'pass') return;
    add(c.listing_id, c.sender_id, 'card-' + i);
  });
  for (const m of matches || []) {
    if (!m?.listing_id) continue;
    const renter = m.user_id_1 === hostId ? m.user_id_2 : m.user_id_1;
    add(m.listing_id, renter);
  }
  const out: Record<string, number> = {};
  byListing.forEach((set, id) => { out[id] = set.size; });
  return out;
}

/** True for threads that should be tagged "Host" in a renter's list (a "Contact host" thread or a host participant). */
export function isHostThread(c: { listingId?: string | null; participant?: { role?: string | null } | null } | null | undefined): boolean {
  if (!c) return false;
  if (c.listingId) return true;
  const r = c.participant?.role;
  return r === 'host' || r === 'agent' || r === 'company';
}
