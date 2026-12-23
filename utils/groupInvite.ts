import { finiteBudgetMax } from './money';
import { formatFriendlyMoveInDate } from './dateUtils';
// group-invites-1215: pure helpers shared by web and native for "Add to group", invites and suggestions.

export const INVITE_TTL_DAYS = 7;
const DAY = 24 * 60 * 60 * 1000;

export type InviteStatus = 'pending' | 'accepted' | 'declined' | 'cancelled' | 'expired';

/** Status as the user should see it. Pending invites expire after 7 days (the server enforces the same at accept time). */
export function effectiveInviteStatus(
  row: { status?: string | null; created_at?: string | null; delivery_status?: string | null } | null | undefined,
  now: number = Date.now(),
): InviteStatus | null {
  if (!row || !row.status) return null;
  if (row.status === 'expired') return row.delivery_status === 'cancelled' ? 'cancelled' : 'expired';
  if (row.status === 'pending') {
    const t = row.created_at ? Date.parse(row.created_at) : NaN;
    if (!Number.isNaN(t) && now - t >= INVITE_TTL_DAYS * DAY) return 'expired';
    return 'pending';
  }
  if (row.status === 'accepted' || row.status === 'declined' || row.status === 'cancelled') return row.status;
  return null;
}

export function inviteStatusLabel(s: InviteStatus | null | undefined): string {
  switch (s) {
    case 'pending': return 'Pending';
    case 'accepted': return 'Joined';
    case 'declined': return 'Declined';
    case 'cancelled': return 'Cancelled';
    case 'expired': return 'Expired';
    default: return '';
  }
}

/** The admin can send again after a decline, a cancel or an expiry (rate limit still applies on the server). */
export function canResendInvite(s: InviteStatus | null | undefined): boolean {
  return s === 'declined' || s === 'expired' || s === 'cancelled';
}

export interface MyGroupRow {
  id: string;
  name?: string | null;
  type?: string | null;
  is_archived?: boolean | null;
  max_members?: number | null;
  host_id?: string | null;
  created_by_agent?: string | null;
  agent_assembled?: boolean | null;
  members?: { user_id?: string; role?: string | null; status?: string | null }[] | null;
  last_activity_at?: string | null;
}

export function isRoommateGroup(g: MyGroupRow): boolean {
  return !g.is_archived && (g.type || 'roommate') !== 'listing_inquiry' && !g.host_id && !g.created_by_agent && !g.agent_assembled;
}

export function activeMemberCount(g: MyGroupRow): number {
  return (g.members || []).filter((m) => (m.status || 'active') === 'active').length;
}

export function hasRoom(g: MyGroupRow): boolean {
  return activeMemberCount(g) < (g.max_members || 4);
}

export function myRole(g: MyGroupRow, userId: string): string | null {
  const m = (g.members || []).find((x) => x.user_id === userId && (x.status || 'active') === 'active');
  return m ? (m.role || 'member') : null;
}

/**
 * Who can do what for "Add {name} to my group" on a profile or in a 1:1 chat.
 * addable: groups I run that have room and that the other person is not in. suggestable: groups I'm a member (not admin) of, same rules.
 */
export function groupActionsFor(groups: MyGroupRow[], userId: string, otherUserId: string): { addable: MyGroupRow[]; suggestable: MyGroupRow[] } {
  const ok = (g: MyGroupRow) => isRoommateGroup(g) && hasRoom(g) && !(g.members || []).some((m) => m.user_id === otherUserId && (m.status || 'active') === 'active');
  return {
    addable: groups.filter((g) => ok(g) && myRole(g, userId) === 'admin'),
    suggestable: groups.filter((g) => ok(g) && myRole(g, userId) === 'member'),
  };
}

/** Most recently active first: last group message, else when the group was created. */
export function sortGroupsByActivity<T extends { last_activity_at?: string | null; created_at?: string | null; updated_at?: string | null }>(groups: T[]): T[] {
  const ts = (g: T) => Date.parse(g.last_activity_at || g.updated_at || g.created_at || '') || 0;
  return [...groups].sort((a, b) => ts(b) - ts(a));
}

export function formatBudgetRange(min?: number | null, max?: number | null): string | null {
  const f = (n: number) => '$' + Math.round(n).toLocaleString('en-US');
  const lo = min && min > 0 ? min : null;
  const hi = finiteBudgetMax(max);
  if (lo && hi) return lo === hi ? f(lo) : `${f(lo)}–${f(hi)}`;
  if (lo) return `from ${f(lo)}`;
  if (hi) return `up to ${f(hi)}`;
  return null;
}

export function formatMoveInMonth(date?: string | null): string | null {
  if (!date) return null;
  const m = /^(\d{4})-(\d{2})/.exec(date);
  if (!m) return null;
  const names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const idx = Number(m[2]) - 1;
  return idx >= 0 && idx < 12 ? `${names[idx]} ${m[1]}` : null;
}

/** Friendly move-in date for invite cards: includes the day when a full YYYY-MM-DD is present ("Mar 1, 2027"). */
export function formatMoveInDisplay(date?: string | null): string | null {
  if (!date) return null;
  const s = String(date).trim();
  if (!s) return null;
  if (/^\d{4}-\d{2}-\d{2}/.test(s) || /^\d{4}-\d{2}$/.test(s)) {
    return formatFriendlyMoveInDate(s);
  }
  return formatMoveInMonth(s);
}

export function dealbreakerNote(count: number): string | null {
  if (!count) return null;
  return count === 1 ? '1 possible dealbreaker' : `${count} possible dealbreakers`;
}

/** Friendly text for server refusals (the RPC messages are already user-facing). */
export function friendlyInviteError(e: any): string {
  const msg = String(e?.message || e || '');
  if (/rhome_renter_plan_required/.test(msg)) return 'Groups need a Rhome Plus or Elite plan.';
  if (/rhome_renter_group_limit/.test(msg)) return msg.replace(/^rhome_renter_group_limit:\s*/, '');
  if (/JWT|not authenticated/i.test(msg)) return 'Please sign in again.';
  return msg || 'Something went wrong. Try again.';
}

/**
 * bugfix-batch-1222: resending a declined / expired / cancelled invite reuses the same group_invites row (unique per
 * group + invitee) and posts a NEW card. Every card reads the row's live status, so after a resend the old card also
 * turned back to Pending / Join. A card is superseded when a newer group_invite card for the same invite exists in the
 * chat; superseded cards keep their old outcome and never show Join / Decline / Send again.
 */
export function supersededInviteCardIds(
  messages: Array<{ id: string; message_type?: string | null; metadata?: any; timestamp?: string | null; created_at?: string | null }>,
): Set<string> {
  const cards = messages.filter((m) => m.message_type === 'group_invite' && m.metadata?.inviteId);
  const time = (m: { timestamp?: string | null; created_at?: string | null }) => Date.parse(m.timestamp || m.created_at || '') || 0;
  const newest = new Map<string, { id: string; t: number }>();
  for (const m of cards) {
    const key = String(m.metadata.inviteId);
    const t = time(m);
    const cur = newest.get(key);
    if (!cur || t > cur.t || (t === cur.t && m.id > cur.id)) newest.set(key, { id: m.id, t });
  }
  const out = new Set<string>();
  for (const m of cards) {
    const key = String(m.metadata.inviteId);
    if (newest.get(key)?.id !== m.id) out.add(m.id);
  }
  return out;
}

/** Status text for a superseded card: its own outcome when the invite row still shows it, else "Replaced". */
export function supersededInviteLabel(live: InviteStatus | null | undefined): string {
  if (live === 'declined' || live === 'cancelled' || live === 'expired') return inviteStatusLabel(live);
  return 'Replaced by a newer invite';
}

/** Format a group invite message or conversation preview for the viewer (sender vs recipient). */
export function formatGroupInvitePreview(
  content: string | null | undefined,
  senderId: string | null | undefined,
  currentUserId: string | null | undefined,
  messageType?: string | null,
): string | null {
  if (content == null) return null;
  const text = String(content);
  if (!text) return text;
  if (!senderId || !currentUserId || senderId !== currentUserId) return text;
  if (/^You sent (?:an invite to join|a group invite)\b/i.test(text)) {
    return text;
  }
  if (/^Invited you to join\b/i.test(text)) {
    return text.replace(/^Invited you to join\b/i, 'You sent an invite to join');
  }
  if (messageType === 'group_invite') {
    return 'You sent a group invite';
  }
  return text;
}

/**
 * True when a DM thread has an incoming, non-superseded group_invite message whose invite is still pending
 * (or whose status has not resolved yet). Used so opening a DM with a pending invite card does not auto-clear read state.
 */
export function hasUnresolvedPendingInvite(
  messages: Array<{ id?: string; sender_id?: string | null; message_type?: string | null; metadata?: any }>,
  viewerId: string | null | undefined,
  inviteStatuses: Record<string, InviteStatus | null | undefined>,
  supersededIds?: Set<string>,
): boolean {
  if (!viewerId) return false;
  for (const m of messages || []) {
    if (m.message_type !== 'group_invite') continue;
    if (m.sender_id === viewerId) continue;
    if (m.id && supersededIds?.has(m.id)) continue;
    const inviteId = m.metadata?.inviteId;
    if (!inviteId) continue;
    const status = inviteStatuses[String(inviteId)];
    if (status === undefined || status === 'pending') return true;
  }
  return false;
}
