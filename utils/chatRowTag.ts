/**
 * CTO-63 (Wave 1): one inbox, no filter tabs. Each row gets a small tag so people can tell threads apart at a glance.
 * Pure helper used by the native Messages list (tests/chatTierA1214.test.ts).
 */
export type ChatRowTag = 'Roommate' | 'Host' | 'Renter' | 'Group' | 'Support';

/**
 * fixes-1215b: a "Contact host" thread (listingId set) or a host participant is tagged "Host" for renters (it used to
 * say "Roommate"). In a host's own inbox (viewerIsHost) the same listing threads are tagged "Renter".
 */
export function chatRowTag(conv: {
  id?: string | null;
  isInquiryThread?: boolean;
  isSupport?: boolean;
  isGroup?: boolean;
  listingId?: string | null;
  participant?: { role?: string | null; hostType?: string | null } | null;
}, viewerIsHost = false): ChatRowTag {
  if (conv.isSupport) return 'Support';
  const id = String(conv.id || '');
  const inquiry = !!conv.isInquiryThread || !!conv.listingId || id.startsWith('inquiry_') || id.startsWith('conv-interest-');
  if (inquiry) return viewerIsHost ? 'Renter' : 'Host';
  if (conv.isGroup || id.startsWith('group-')) return 'Group';
  const role = conv.participant?.role;
  if (role === 'host' || role === 'agent' || role === 'company') return 'Host';
  if (viewerIsHost && role === 'renter') return 'Renter';
  return 'Roommate';
}

/** Badge number for the Messages tab: real unread messages, capped for display. */
export function badgeText(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '';
  return n > 99 ? '99+' : String(Math.floor(n));
}
