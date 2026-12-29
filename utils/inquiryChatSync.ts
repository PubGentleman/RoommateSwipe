import type { InterestCard } from '../types/models';
import { formatBudgetDisplay } from './money';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_RE.test(value.trim());
}

export function isLocalInterestConvId(id: unknown): boolean {
  return typeof id === 'string' && id.startsWith('conv-interest-');
}

export function matchIdFromConvId(id: unknown): string | null {
  if (typeof id !== 'string') return null;
  if (id.startsWith('conv_')) {
    const raw = id.slice(5);
    return isUuid(raw) ? raw : null;
  }
  return isUuid(id) ? id : null;
}

/**
 * Columns requested from public.interest_cards on renter ExploreScreen.
 * Matches the live schema (sender_id, recipient_id, listing_id, action, status, personal_note, created_at).
 */
export const RENTER_INTEREST_CARDS_SELECT =
  'id, sender_id, recipient_id, listing_id, action, status, personal_note, created_at';

export function mapRemoteInterestCard(
  row: any,
  user: { id: string; name?: string; profilePicture?: string },
  existingLocal?: InterestCard
): InterestCard | null {
  if (!row?.listing_id) return null;
  return {
    id: row.id,
    renterId: row.sender_id || user.id,
    renterName: user.name || existingLocal?.renterName || '',
    renterPhoto: user.profilePicture || existingLocal?.renterPhoto || '',
    hostId: row.recipient_id || existingLocal?.hostId || '',
    propertyId: row.listing_id,
    propertyTitle: existingLocal?.propertyTitle || '',
    compatibilityScore: existingLocal?.compatibilityScore ?? 0,
    budgetRange: existingLocal?.budgetRange || '',
    moveInDate: existingLocal?.moveInDate || '',
    lifestyleTags: existingLocal?.lifestyleTags || [],
    personalNote: row.personal_note || '',
    status: (row.status || 'pending') as InterestCard['status'],
    isSuperInterest: row.action === 'super_interest',
    createdAt: row.created_at || existingLocal?.createdAt || new Date().toISOString(),
  };
}

/**
 * Format a renter's budget snapshot for listing-detail inquiry sheets without ever
 * leaking the raw 10001 "No limit" sentinel or omitting the "$" currency sign.
 */
export function formatRenterBudgetSnapshot(profileData?: {
  budget?: number | null;
  budgetMin?: number | null;
  budgetMax?: number | null;
  budgetNoLimit?: boolean | null;
} | null): string {
  if (!profileData) return 'Not set';
  const min = profileData.budgetMin ?? null;
  const max = profileData.budgetMax ?? profileData.budget ?? null;
  const hasMin = typeof min === 'number' && Number.isFinite(min) && min > 0;
  const hasMax = typeof max === 'number' && Number.isFinite(max) && max > 0;

  if (!hasMin && hasMax && max < 10001 && !profileData.budgetNoLimit) {
    return `$${max.toLocaleString('en-US')}/mo`;
  }

  return formatBudgetDisplay({
    min,
    max,
    noLimit: profileData.budgetNoLimit ?? null,
    emptyLabel: 'Not set',
    noLimitLabel: 'No limit',
    suffix: '/mo',
    separator: '–',
    fromLabel: 'From',
    upToLabel: 'Up to',
  });
}

export function shouldShowUpgradeBanner(isBasic: boolean, betaMode: boolean): boolean {
  return isBasic && !betaMode;
}

/**
 * Reconcile legacy local-only `conv-interest-...` threads with real Supabase `conv_<matchId>`
 * conversations for the same (renter, host) pair. Whenever a Supabase match exists for that
 * counterparty, metadata from the local inquiry thread is merged onto `conv_<matchId>` and the
 * dead local-only `conv-interest-...` entry is removed.
 */
export function reconcileInquiryConversations<T extends Record<string, any>>(
  conversations: T[],
  currentUserId: string
): { merged: T[]; replacedLocalIds: string[] } {
  const realByOtherId = new Map<string, T>();
  for (const conv of conversations) {
    const mid = conv?.matchId || matchIdFromConvId(conv?.id);
    const otherId = conv?.participant?.id;
    if (mid && otherId && !isLocalInterestConvId(conv?.id)) {
      if (!realByOtherId.has(otherId)) {
        realByOtherId.set(otherId, conv);
      }
    }
  }

  const replacedLocalIds: string[] = [];
  const enriched = new Map<string, T>();

  for (const conv of conversations) {
    if (!isLocalInterestConvId(conv?.id)) continue;
    const otherId =
      conv?.hostId && conv.hostId !== currentUserId
        ? conv.hostId
        : conv?.participant?.id;
    if (!otherId) continue;
    const real = realByOtherId.get(otherId);
    if (!real) continue;

    replacedLocalIds.push(conv.id);
    const base = enriched.get(real.id) || real;
    enriched.set(real.id, {
      ...base,
      isInquiryThread: base.isInquiryThread || conv.isInquiryThread || true,
      isSuperInterest: base.isSuperInterest || conv.isSuperInterest || false,
      inquiryStatus: base.inquiryStatus || conv.inquiryStatus,
      inquiryId: base.inquiryId || conv.inquiryId,
      listingId: base.listingId || conv.listingId || conv.propertyId,
      propertyId: base.propertyId || conv.propertyId || conv.listingId,
      listingTitle: base.listingTitle || conv.listingTitle,
      listingPhoto: base.listingPhoto || conv.listingPhoto,
      listingPrice: base.listingPrice ?? conv.listingPrice,
      hostId: base.hostId || conv.hostId,
      hostName: base.hostName || conv.hostName,
      matchId: base.matchId || matchIdFromConvId(base.id) || undefined,
    } as T);
  }

  const replacedSet = new Set(replacedLocalIds);
  const merged = conversations
    .filter((c) => !replacedSet.has(c?.id))
    .map((c) => enriched.get(c.id) || c);

  return { merged, replacedLocalIds };
}

/**
 * True when a conversation is a Supabase-backed match row (conv_<matchId>) tied to a listing
 * intro or cold direct message (sent from web or another device without a local conv-interest- row).
 */
export function isSupabaseListingOrColdConv(conv: Record<string, any> | null | undefined): boolean {
  if (!conv || typeof conv.id !== 'string' || !conv.id.startsWith('conv_')) return false;
  return Boolean(conv.listingId || conv.propertyId || conv.matchType === 'cold');
}

/**
 * Filter visible direct/match conversations for the Messages list across host, place-seeker,
 * and roommate-seeker modes. Keeps web-sent listing intros (conv_<matchId> with listingId
 * or matchType: 'cold') visible for place-seekers instead of dropping them.
 */
export function filterVisibleConversations<T extends Record<string, any>>(
  conversations: T[],
  opts: {
    userId: string;
    isHostMode: boolean;
    isPlaceSeeker: boolean;
    blockedIds?: string[];
    matches?: Array<{ userId1: string; userId2: string }>;
  }
): T[] {
  const blocked = new Set(opts.blockedIds || []);
  const matches = opts.matches || [];
  return conversations.filter((c) => {
    const participantId = c?.participant?.id;
    if (participantId && blocked.has(participantId)) return false;

    if (opts.isHostMode) {
      return (
        (typeof c.id === 'string' && c.id.startsWith('conv-interest-') && c.hostId === opts.userId) ||
        (!!c.isInquiryThread && c.hostId === opts.userId) ||
        // fixes-1215b: renter "Contact host" threads are 1:1 matches (conv_<matchId>) that carry the listing id.
        (typeof c.id === 'string' && c.id.startsWith('conv_') && !!c.listingId)
      );
    }

    if (opts.isPlaceSeeker) {
      return (
        (!!c.isInquiryThread && c.hostId !== opts.userId) ||
        (typeof c.id === 'string' && c.id.startsWith('conv-interest-') && participantId !== opts.userId) ||
        (isSupabaseListingOrColdConv(c) && participantId !== opts.userId)
      );
    }

    const isSupabaseMatchConv =
      typeof c.id === 'string' &&
      c.id.startsWith('conv_') &&
      (c.matchType === 'mutual' || c.matchType === 'super_interest' || c.matchType === 'cold' || !!c.listingId);
    return (
      (!!c.isInquiryThread && c.hostId !== opts.userId) ||
      (typeof c.id === 'string' && c.id.startsWith('conv-interest-') && participantId !== opts.userId) ||
      isSupabaseMatchConv ||
      matches.some(
        (match) =>
          (match.userId1 === opts.userId && match.userId2 === participantId) ||
          (match.userId2 === opts.userId && match.userId1 === participantId)
      )
    );
  });
}

/**
 * Bucket a conversation under 'direct' (listing inquiries / cold listing intros) or 'people'
 * (peer roommate matches) so place-seekers see Supabase listing intros under the Direct filter too.
 */
export function getConversationCategory(conv: Record<string, any> | null | undefined): 'people' | 'direct' | 'groups' {
  if (conv?.isGroup || (typeof conv?.id === 'string' && conv.id.startsWith('group-'))) {
    return 'groups';
  }
  if (conv?.isInquiryThread || conv?.listingId || conv?.propertyId || conv?.matchType === 'cold') {
    return 'direct';
  }
  return 'people';
}
