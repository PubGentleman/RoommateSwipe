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
  // Group inquiry chats live in group_messages, never in the 1:1 messages table.
  if (conversationId.startsWith('inquiry_')) return null;
  if (conversationId.startsWith('conv_')) return conversationId.slice(5);
  return conversationId;
}

/** True when a push for this match/group belongs to the open chat (accepts both key styles). */
export function pushBelongsToChat(data: { matchId?: unknown; groupId?: unknown } | null | undefined, conversationId: string, matchId: string | null, groupId?: string | null): boolean {
  if (!data) return false;
  if (data.matchId && (data.matchId === conversationId || data.matchId === matchId)) return true;
  return !!groupId && data.groupId === groupId;
}

/**
 * The group whose group_messages store a chat uses, or null for 1:1 chats. 'group-<id>' is a renter group chat and
 * 'inquiry_<id>' a listing inquiry group (members + host). Text, photos and files all go to this one store.
 * Only an inquiry_ conversation id makes inquiryGroup.id count, so an interest card id can never be used as a group id.
 */
export function groupIdForChat(conversationId: string, inquiryGroupId?: string | null): string | null {
  if (!conversationId) return null;
  if (conversationId.startsWith('group-')) return conversationId.slice(6) || null;
  if (conversationId.startsWith('inquiry_')) return inquiryGroupId || conversationId.slice(8) || null;
  return null;
}

/** Where the host's chat button on an accepted interest card goes. */
export function acceptedInterestChatParams(
  card: { id: string; groupId?: string | null; renterId?: string; renterName?: string; propertyId?: string; propertyTitle?: string; status?: string },
  hostId: string,
  matchId?: string | null,
): Record<string, any> {
  if (card.groupId) {
    return {
      conversationId: 'inquiry_' + card.groupId,
      inquiryGroup: {
        id: card.groupId, listingId: card.propertyId || '', listingAddress: card.propertyTitle || '', hostId,
        inquiryStatus: card.status || 'accepted', addressRevealed: true,
      },
    };
  }
  if (matchId) return chatParamsForMatch(matchId, card.renterId, card.renterName);
  return {
    conversationId: 'conv-interest-' + card.id,
    ...(card.renterId ? { otherUser: { id: card.renterId, name: card.renterName || '' } } : {}),
  };
}
