/**
 * One shape for opening a 1:1 chat on the phone (Dec 14 2026 check of the inquiry -> chat path).
 * The inbox (MessagesScreen) keys 1:1 conversations as conv_<matchId>; ChatScreen loads messages by match id.
 * Passing a bare match id as conversationId still loaded the messages, but the unread reset, safety-banner key and
 * the inbox entry used a different key. Use chatParamsForMatch everywhere a match id opens a chat.
 */
export function conversationIdForMatch(matchId: string): string {
  return matchId.startsWith('conv_') ? matchId : 'conv_' + matchId;
}

export function chatParamsForMatch(matchId: string, otherId?: string | null, otherName?: string | null) {
  return {
    conversationId: conversationIdForMatch(matchId),
    matchId: matchId.startsWith('conv_') ? matchId.slice(5) : matchId,
    ...(otherId ? { otherUser: { id: otherId, name: otherName || '' } as any } : {}),
  };
}

/** The match id ChatScreen uses for messages (same rule ChatScreen has always used, now shared and tested). */
export function matchIdFromConversation(conversationId: string, routeMatchId?: string | null): string | null {
  if (routeMatchId) return routeMatchId;
  if (conversationId.startsWith('conv-interest-')) return null;
  if (conversationId.startsWith('conv_')) return conversationId.slice(5);
  return conversationId;
}

/** True when a push for this match/group belongs to the open chat (accepts both key styles). */
export function pushBelongsToChat(data: { matchId?: unknown; groupId?: unknown } | null | undefined, conversationId: string, matchId: string | null, groupId?: string | null): boolean {
  if (!data) return false;
  if (data.matchId && (data.matchId === conversationId || data.matchId === matchId)) return true;
  return !!groupId && data.groupId === groupId;
}
