// CTO-248: pure helpers for chat message pushes (1:1 messages + group_messages). No Deno or network APIs, so vitest can import it.

export const PREVIEW_MAX = 80;
export const THROTTLE_SECONDS = 60;

/** Short text shown after the sender's name. Non-text messages get a plain label. */
export function messagePreview(content: string | null | undefined, messageType?: string | null): string {
  const mt = (messageType || 'text').toLowerCase();
  if (mt === 'image' || mt === 'images' || mt === 'photo') return 'Sent a photo';
  if (mt === 'voice' || mt === 'audio') return 'Sent a voice message';
  if (mt === 'file') return 'Sent a file';
  if (mt === 'visit_request') return 'Sent a visit request';
  if (mt === 'booking_offer') return 'Sent a booking offer';
  if (mt === 'group_invite') return 'Sent a group invite';
  const text = String(content ?? '').replace(/\s+/g, ' ').trim();
  if (!text) return 'Sent a message';
  const chars = Array.from(text);
  return chars.length > PREVIEW_MAX ? chars.slice(0, PREVIEW_MAX - 1).join('').trimEnd() + '\u2026' : text;
}

/** "{First name}: {preview}" */
export function messagePushBody(firstName: string, content: string | null | undefined, messageType?: string | null): string {
  return `${firstName}: ${messagePreview(content, messageType)}`;
}

/** users.notification_preferences.messages === false turns message pushes off. Missing or {} means on (the screen default). */
export function messagesPrefEnabled(prefs: unknown): boolean {
  if (!prefs || typeof prefs !== 'object') return true;
  return (prefs as Record<string, unknown>).messages !== false;
}

/** Collapse / thread key so a burst in one chat replaces itself on the phone instead of stacking. */
export function collapseKey(kind: 'match' | 'group', id: string): string {
  return (kind === 'match' ? 'msg-' : 'grp-') + id;
}

/** Where a tap should land. Roommate groups open 'group-<id>'; listing inquiry groups (members + host) open 'inquiry_<id>'. */
export function groupConversationId(group: { listing_id?: string | null; host_id?: string | null; inquiry_status?: string | null; type?: string | null } | null | undefined, groupId: string): string {
  const inquiry = !!group && (!!group.listing_id || !!group.host_id || !!group.inquiry_status || group.type === 'inquiry' || group.type === 'apartment_inquiry');
  return (inquiry ? 'inquiry_' : 'group-') + groupId;
}
