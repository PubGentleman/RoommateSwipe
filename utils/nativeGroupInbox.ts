import type { Conversation } from '../types/models';

/**
 * Native Messages inbox (Dec 29 2026): include the renter's roommate group chats, the same way the web inbox does
 * (WebMessagesScreen merges getGroupConversations(user.id) into the conversation list).
 * getGroupConversations returns web-shaped rows: matchId 'group-<id>', groupId, isGroup, participant.display_name,
 * lastMessage, lastMessageAt, unreadCount. The native inbox keys rows by id and reads participant.name / unread / timestamp.
 */
export function isNativeGroupConversation(c: { id?: unknown; isGroup?: unknown } | null | undefined): boolean {
  return !!c && (!!c.isGroup || (typeof c.id === 'string' && c.id.startsWith('group-')));
}

export function mapGroupConversationForNativeInbox(row: any, safeDate: (v: any) => Date): Conversation & { isGroup: true; memberCount?: number | null } {
  const id = String(row?.matchId || (row?.groupId ? 'group-' + row.groupId : ''));
  return {
    id,
    groupId: row?.groupId || (id.startsWith('group-') ? id.slice(6) : undefined),
    isGroup: true,
    participant: {
      id: '',
      name: row?.participant?.display_name || row?.participant?.name || 'Group chat',
      photo: undefined,
      online: false,
    },
    memberCount: row?.memberCount ?? null,
    lastMessage: row?.lastMessage || 'No messages yet',
    timestamp: safeDate(row?.lastMessageAt).toISOString(),
    unread: row?.unreadCount || 0,
    messages: [],
  } as any;
}

/** Adds group rows that are not already present (by id). Existing rows win. */
export function mergeGroupConversations<T extends { id: string }>(conversations: T[], groups: T[]): T[] {
  const seen = new Set(conversations.map((c) => c.id));
  const out = [...conversations];
  for (const g of groups) {
    if (!g?.id || seen.has(g.id)) continue;
    seen.add(g.id);
    out.push(g);
  }
  return out;
}
