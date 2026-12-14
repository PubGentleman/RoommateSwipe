import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { groupIdForChat, matchIdFromConversation, acceptedInterestChatParams } from '../utils/chatRoute';

const read = (p: string) => readFileSync(p, 'utf8');

describe('group inquiry chats use one store (group_messages)', () => {
  it('groupIdForChat', () => {
    expect(groupIdForChat('inquiry_g1')).toBe('g1');
    expect(groupIdForChat('inquiry_g1', 'g1')).toBe('g1');
    expect(groupIdForChat('group-g2')).toBe('g2');
    expect(groupIdForChat('conv_m1')).toBeNull();
    expect(groupIdForChat('m1')).toBeNull();
    // An interest card id passed as inquiryGroup.id on a conv-interest chat is never treated as a group.
    expect(groupIdForChat('conv-interest-card9', 'card9')).toBeNull();
    expect(groupIdForChat('')).toBeNull();
  });
  it('inquiry chats never resolve to a 1:1 match id', () => {
    expect(matchIdFromConversation('inquiry_g1')).toBeNull();
    expect(matchIdFromConversation('conv_m1')).toBe('m1');
  });
  it('ChatScreen: load, older, realtime, text and attachments all key off chatGroupId', () => {
    const c = read('screens/shared/ChatScreen.tsx');
    expect(c).toContain('const chatGroupId = groupIdForChat(conversationId, inquiryGroup?.id);');
    expect(c.match(/const isGroupChatLoad = !!chatGroupId;/g)?.length).toBe(2);
    expect(c).toContain('const isGroupSend = !!chatGroupId;');
    expect(c).toContain('if (!chatGroupId) return;\n    const groupId = chatGroupId;\n    const subscription = subscribeToGroupMessages');
    expect(c).not.toContain("inquiryGroup?.id || conversationId.replace('inquiry_', '')");
    expect(c.match(/if \(chatGroupId\) \{\n\s+const groupId = chatGroupId;/g)?.length).toBe(4);
    // the old text path keyed off the 'group-' prefix only
    expect(c).not.toContain("const isGroupSend = conversationId.startsWith('group-');\n");
    // photos keep their type and metadata when read back
    expect(c).toContain("message_type: msg.messageType || 'text'");
  });
  it('group messages load and stream message_type and metadata', () => {
    const g = read('services/groupService.ts');
    expect(g).toContain('id, group_id, sender_id, content, created_at, message_type, metadata,');
    expect(g).toContain("messageType: msg.message_type || 'text'");
    expect(g).toContain("messageType: (msg as any).message_type || 'text'");
  });
  it('web chat uses the same group store for inquiry chats', () => {
    const w = read('screens/web/WebChatScreen.tsx');
    expect(w).toContain('groupIdForChat(');
    expect(w).toContain('getGroupMessages(chatGroupId');
    expect(w).toContain('await sendGroupMessage(user.id, chatGroupId, text);');
    expect(w).toContain('subscribeToGroupMessages(chatGroupId');
  });
});

describe("host's accepted-interest chat", () => {
  const base = { id: 'card1', renterId: 'r1', renterName: 'Ana', propertyId: 'L1', propertyTitle: '12 Main', status: 'accepted' };
  it('group interest opens the inquiry group, not the card id', () => {
    const p = acceptedInterestChatParams({ ...base, groupId: 'g7' }, 'h1');
    expect(p.conversationId).toBe('inquiry_g7');
    expect(p.inquiryGroup.id).toBe('g7');
    expect(p.inquiryGroup.hostId).toBe('h1');
  });
  it('1:1 interest opens the match', () => {
    const p = acceptedInterestChatParams(base, 'h1', 'm5');
    expect(p.conversationId).toBe('conv_m5');
    expect(p.matchId).toBe('m5');
    expect(p.inquiryGroup).toBeUndefined();
  });
  it('no match yet: no inquiryGroup carrying the card id', () => {
    const p = acceptedInterestChatParams(base, 'h1', null);
    expect(p.conversationId).toBe('conv-interest-card1');
    expect(p.inquiryGroup).toBeUndefined();
    expect(p.otherUser.id).toBe('r1');
  });
  it('HostInquiriesScreen uses the helper', () => {
    const s = read('screens/host/HostInquiriesScreen.tsx');
    expect(s).toContain("navigation.navigate('Chat', acceptedInterestChatParams(card, user?.id || '', matchId) as any);");
    expect(s).not.toMatch(/inquiryGroup: \{\n\s+id: card\.id,/);
  });
});
