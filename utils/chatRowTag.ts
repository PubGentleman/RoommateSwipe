/**
 * CTO-63 (Wave 1): one inbox, no filter tabs. Each row gets a small tag so people can tell threads apart at a glance.
 * Pure helper used by the native Messages list (tests/chatTierA1214.test.ts).
 */
export type ChatRowTag = 'Roommate' | 'Host' | 'Group' | 'Support';

export function chatRowTag(conv: {
  id?: string | null;
  isInquiryThread?: boolean;
  isSupport?: boolean;
  isGroup?: boolean;
  participant?: { role?: string | null; hostType?: string | null } | null;
}): ChatRowTag {
  if (conv.isSupport) return 'Support';
  if (conv.isInquiryThread || String(conv.id || '').startsWith('inquiry_') || String(conv.id || '').startsWith('conv-interest-')) return 'Host';
  if (conv.isGroup || String(conv.id || '').startsWith('group-')) return 'Group';
  const role = conv.participant?.role;
  if (role === 'host' || role === 'agent' || role === 'company') return 'Host';
  return 'Roommate';
}

/** Badge number for the Messages tab: real unread messages, capped for display. */
export function badgeText(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '';
  return n > 99 ? '99+' : String(Math.floor(n));
}
