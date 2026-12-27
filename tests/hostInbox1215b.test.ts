import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { mergeHostInbox, countListingInquiries, isHostThread } from '../utils/hostInbox';
import { chatRowTag } from '../utils/chatRowTag';
import { sumUnread } from '../utils/sidebarStats';

const HOST = 'host-1';

describe('fixes-1215b host inbox', () => {
  it('shows "Contact host" match threads next to legacy inquiry groups, newest first, with unread counts', () => {
    const groups = [{ id: 'conv-interest-g1', listingId: 'L0', participant: { id: 'r0', display_name: 'Old R.' }, lastMessage: 'old', timestamp: '2026-12-01T10:00:00Z', unread: 1 }];
    const matches = [
      { matchId: 'm1', matchType: 'cold', listingId: 'L1', participant: { id: 'r1', display_name: 'Renter F.', role: 'renter' }, lastMessage: 'Hi, is it available?', lastMessageAt: '2026-12-15T18:00:00Z', unreadCount: 2 },
      { matchId: 'm2', matchType: 'cold', listingId: 'L1', participant: { id: 'r2', display_name: 'Other R.', role: 'renter' }, lastMessage: 'Hello', lastMessageAt: '2026-12-15T17:00:00Z', unreadCount: 0 },
    ];
    const rows = mergeHostInbox(HOST, groups, matches);
    expect(rows.map((r) => r.matchId)).toEqual(['m1', 'm2', 'conv-interest-g1']);
    expect(rows[0]).toMatchObject({ isInquiryThread: true, hostId: HOST, listingId: 'L1', unreadCount: 2 });
    expect(rows[0].participant?.display_name).toBe('Renter F.');
    expect(rows[2]).toMatchObject({ groupId: 'g1', isInquiryThread: true, unreadCount: 1 });
    expect(sumUnread(rows as any)).toBe(3);
  });

  it('never lists a thread twice and copes with empty / failed sources', () => {
    const m = { matchId: 'm1', listingId: 'L1', participant: { id: 'r1' }, lastMessageAt: '2026-12-15T18:00:00Z', unreadCount: 1 };
    expect(mergeHostInbox(HOST, null, [m, m])).toHaveLength(1);
    expect(mergeHostInbox(HOST, undefined, undefined)).toEqual([]);
  });

  it('a host roommate match (no listing) stays in the inbox but is not an inquiry thread', () => {
    const rows = mergeHostInbox(HOST, [], [{ matchId: 'm9', participant: { id: 'r9', role: 'renter' }, lastMessageAt: '2026-12-15T18:00:00Z' }]);
    expect(rows[0]).toMatchObject({ isInquiryThread: false, hostId: null });
  });

  it('counts inquiries per listing as distinct renters (interest card and/or Contact host thread)', () => {
    const cards = [{ listing_id: 'L1', sender_id: 'r1' }, { listing_id: 'L1', sender_id: 'r3' }, { listing_id: 'L2', sender_id: 'r1' }];
    const matches = [
      { listing_id: 'L1', user_id_1: 'r1', user_id_2: HOST },   // same renter as a card: counted once
      { listing_id: 'L1', user_id_1: 'r2', user_id_2: HOST },
      { listing_id: 'L3', user_id_1: HOST, user_id_2: 'r4' },
      { listing_id: null, user_id_1: 'r5', user_id_2: HOST },
    ];
    expect(countListingInquiries(HOST, cards, matches)).toEqual({ L1: 3, L2: 1, L3: 1 });
    expect(countListingInquiries(HOST, null, null)).toEqual({});
  });

  it('tags threads: renters see "Host" for Contact host threads and host participants; hosts see "Renter"', () => {
    expect(chatRowTag({ id: 'm1', listingId: 'L1', participant: { role: 'host' } })).toBe('Host');
    expect(chatRowTag({ id: 'm1', participant: { role: 'host' } })).toBe('Host');
    expect(chatRowTag({ id: 'm1', participant: { role: 'renter' } })).toBe('Roommate');
    expect(chatRowTag({ id: 'm1', listingId: 'L1', participant: { role: 'renter' } }, true)).toBe('Renter');
    expect(chatRowTag({ id: 'group-g1', isGroup: true }, false)).toBe('Group');
    expect(isHostThread({ listingId: 'L1' })).toBe(true);
    expect(isHostThread({ participant: { role: 'agent' } })).toBe(true);
    expect(isHostThread({ participant: { role: 'renter' } })).toBe(false);
  });

  it('wires the host inbox into the web Messages page, the native Messages list, the sidebar and My Listings', () => {
    const web = fs.readFileSync('screens/web/WebMessagesScreen.tsx', 'utf8');
    expect(web).toContain('mergeHostInbox(user.id, hostGroups, matchConvs');
    expect(web).toContain('getGroupConversations(user.id)');
    const native = fs.readFileSync('screens/shared/MessagesScreen.tsx', 'utf8');
    const syncUtil = fs.readFileSync('utils/inquiryChatSync.ts', 'utf8');
    expect(native).toContain('filterVisibleConversations(');
    expect(syncUtil).toContain("c.id.startsWith('conv_') && !!c.listingId");
    expect(native).toContain('chatRowTag(item as any, isHostMode)');
    const side = fs.readFileSync('services/sidebarService.ts', 'utf8');
    // qa12: the sidebar unread now also includes roommate group chats, via unreadAcrossInbox(userId, host).
    expect(side).toMatch(/getConversations\(userId\)[\s\S]*getHostConversations\(userId\)/);
    expect(side).toContain('unreadAcrossInbox(user.id, true)');
    const myl = fs.readFileSync('screens/web/WebMyListingsScreen.tsx', 'utf8');
    expect(myl).toContain('countListingInquiries(user.id');
    const svc = fs.readFileSync('services/messageService.ts', 'utf8');
    expect(svc).toContain('listingId: match.listing_id || null');
    expect(svc).toMatch(/user1:users!user_id_1\(id, display_name, avatar_url, city, role\)/);
  });
});
