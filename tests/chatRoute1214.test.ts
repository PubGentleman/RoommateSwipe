import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { chatParamsForMatch, conversationIdForMatch, matchIdFromConversation, pushBelongsToChat } from '../utils/chatRoute';

const read = (f: string) => readFileSync(join(__dirname, '..', f), 'utf8');
const M = '7b0c1d2e-0000-4000-8000-000000000001';

describe('phone inquiry -> chat path (match id handling)', () => {
  it('a match id opens the same conversation key the inbox uses, and ChatScreen loads by the bare match id', () => {
    const p = chatParamsForMatch(M, 'host-1', 'Dana');
    expect(p.conversationId).toBe('conv_' + M);
    expect(p.matchId).toBe(M);
    expect(p.otherUser).toEqual({ id: 'host-1', name: 'Dana' });
    expect(matchIdFromConversation(p.conversationId, p.matchId)).toBe(M);
    // already-prefixed ids are not double-prefixed
    expect(conversationIdForMatch('conv_' + M)).toBe('conv_' + M);
    expect(chatParamsForMatch('conv_' + M).matchId).toBe(M);
  });
  it('the old bare-id call loaded the right messages too (same derivation ChatScreen always had)', () => {
    expect(matchIdFromConversation(M)).toBe(M);
    expect(matchIdFromConversation('conv_' + M)).toBe(M);
    expect(matchIdFromConversation('conv-interest-abc')).toBeNull();
    expect(matchIdFromConversation('conv-interest-abc', M)).toBe(M);
  });
  it('push dismissal matches either key style', () => {
    expect(pushBelongsToChat({ matchId: M }, 'conv_' + M, M)).toBe(true);
    expect(pushBelongsToChat({ matchId: 'conv_' + M }, 'conv_' + M, M)).toBe(true);
    expect(pushBelongsToChat({ matchId: 'other' }, 'conv_' + M, M)).toBe(false);
    expect(pushBelongsToChat({ groupId: 'g1' }, 'inquiry_g1', null, 'g1')).toBe(true);
    expect(pushBelongsToChat(null, 'x', null)).toBe(false);
  });
  it('screens use the shared helper', () => {
    expect(read('screens/renter/MyApartmentsScreen.tsx')).toContain("navigation.navigate('Chat', chatParamsForMatch(matchId, otherId, otherName))");
    expect(read('screens/host/HostInquiriesScreen.tsx')).toContain("navigation.navigate('Chat', chatParamsForMatch(matchId, otherId, otherName))");
    const c = read('screens/shared/ChatScreen.tsx');
    expect(c).toContain('matchIdFromConversationId(conversationId, routeMatchId)');
    expect(c).toContain('pushBelongsToChat(data as any, conversationId, matchIdFromConversation, inquiryGroup?.id)');
  });
});
