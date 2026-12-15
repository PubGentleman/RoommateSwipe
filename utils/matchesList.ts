/**
 * Web Matches list (WebMatchesList), Dec 15 2026. getConversations (services/messageService) returns rows shaped
 * { matchId, participant, lastMessage (string | null), lastMessageAt, unreadCount }. The page used to read
 * m.id / m.user1 / m.user2, so every row had no id, gradFor(undefined) threw, and the page showed "No matches yet".
 * Pure mapping, unit tested in tests/matchesList1215.test.ts. Older shapes are still accepted as a fallback.
 */
import { displayNameOf } from './displayName';
import { pickAvatar } from './avatar';

export interface MatchListItem {
  id: string;
  otherId: string;
  name: string;
  initials: string;
  photo: string | null;
  last: string;
  lastAt: string | null;
  unread: number;
  hasMessages: boolean;
  matchType: string | null;
}

export function matchInitials(name: string): string {
  return (name || '?').replace(/\./g, '').split(/\s+/).map((p) => p[0]).filter(Boolean).slice(0, 2).join('').toUpperCase() || '?';
}

export function mapMatchConversation(m: any, userId: string): MatchListItem | null {
  if (!m) return null;
  const id = m.matchId ?? m.id;
  if (!id) return null;
  const other = m.participant || m.otherUser || (m.user1?.id === userId ? m.user2 : m.user1) || (m.user_id_1 === userId ? m.user2 : m.user1) || {};
  const name = displayNameOf(other, '') || other.name || 'Match';
  const lastRaw = m.lastMessage ?? m.last_message ?? null;
  const last = typeof lastRaw === 'string' ? lastRaw : (lastRaw?.content || '');
  const lastAt = m.lastMessageAt ?? (typeof lastRaw === 'object' ? lastRaw?.created_at : null) ?? m.last_message_at ?? m.created_at ?? null;
  return {
    id: String(id),
    otherId: other.id || '',
    name,
    initials: matchInitials(name),
    photo: pickAvatar(other.avatar_url, other.photos),
    last,
    lastAt,
    unread: Number(m.unreadCount ?? m.unread_count ?? m.unread ?? 0) || 0,
    hasMessages: !!last,
    matchType: m.matchType ?? m.match_type ?? null,
  };
}

export function mapMatchConversations(rows: readonly any[] | null | undefined, userId: string): MatchListItem[] {
  return (rows || []).map((m) => mapMatchConversation(m, userId)).filter((x): x is MatchListItem => !!x);
}
