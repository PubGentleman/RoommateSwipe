// Pass 9 (qa11) regression tests (Dec 23, 2026):
// Covers all 2 P1 + 4 P2 fixes (client logic, source invariants, and SQL migration checks).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const sb = vi.hoisted(() => ({
  rpcCalls: [] as Array<{ fn: string; args: any }>,
  rpcResult: {} as Record<string, { data?: any; error?: any }>,
  fromResult: {} as Record<string, any>,
}));

vi.mock('../lib/supabase', () => {
  const makeChain = (table: string): any => {
    const q: any = {
      _table: table,
      select: () => q,
      update: () => q,
      insert: () => q,
      eq: () => q,
      in: () => q,
      neq: () => q,
      or: () => q,
      order: () => q,
      limit: () => q,
      range: () => q,
      single: async () => sb.fromResult[table] ?? { data: { id: 'gm-1', group_id: 'g1', sender_id: 'u1', content: 'hi', created_at: '2026-12-23T19:00:00Z', message_type: 'text' }, error: null },
      maybeSingle: async () => sb.fromResult[table] ?? { data: { listing_id: 'lst-123' }, error: null },
      then: (res: any) => res(sb.fromResult[table] ?? { data: [], error: null }),
    };
    return q;
  };
  return {
    isSupabaseConfigured: true,
    supabase: {
      rpc: async (fn: string, args: any) => {
        sb.rpcCalls.push({ fn, args });
        return sb.rpcResult[fn] ?? { data: null, error: null };
      },
      from: (t: string) => makeChain(t),
      auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) },
      functions: { invoke: async () => ({ data: null, error: null }) },
    },
  };
});

vi.mock('../utils/errorLogger', () => ({ createErrorHandler: () => () => {}, logError: () => {} }));
vi.mock('../services/matchLearningService', () => ({ logMatchSignal: async () => {}, getPreferenceModel: async () => null, refreshPreferenceModel: async () => {} }));
vi.mock('../services/matchWeightService', () => ({ getWeightProfile: async () => null, recordSwipeWithScores: async () => {}, recalculateLearnedWeights: async () => {} }));
vi.mock('../services/renterPaywallService', () => ({
  assertRenterFeature: async () => {},
  assertRoommateChatAllowed: async () => {},
  handleRenterPaywallError: () => false,
  isRenterSwipeLimitError: () => false,
  isRenterGroupLimitError: () => false,
  noteRenterSwipe: () => {},
  requestRenterPaywall: () => {},
  RenterPlanRequiredError: class RenterPlanRequiredError extends Error {},
}));

import { mapNotificationToFeedEvent, resolveActivityAction, isGenericMatchBody } from '../services/activityFeedService';
import { hasUnresolvedPendingInvite } from '../utils/groupInvite';
import { roomChoiceSummary } from '../utils/roomsForRent';
import { recordSwipeAction, acceptInterestCard } from '../services/discoverService';
import { sendGroupMessage } from '../services/groupService';

const root = path.resolve(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');

describe('Pass 9 (qa11) fixes', () => {
  beforeEach(() => {
    sb.rpcCalls = [];
    sb.rpcResult = {};
    sb.fromResult = {};
  });

  it('1. P1: switchMode syncs public.users.role and keeps canSwitchMode for dual-role individual hosts', () => {
    const auth = read('contexts/AuthContext.tsx');
    expect(auth).toContain("const shouldSyncRole = hostType !== 'agent' && hostType !== 'company';");
    expect(auth).toContain('...(shouldSyncRole ? { role: mode } : {}),');
    expect(auth).toContain('setMyHostSetup({ role: mode })');
    expect(auth).toContain("|| hostType === 'individual'");
    expect(auth).toContain('|| hasCompletedHostOnboarding');
    expect(auth).toContain("&& hostType !== 'agent'");
    expect(auth).toContain("&& hostType !== 'company'");
  });

  it('2. P1: create_group sets is_discoverable consistent with is_visible_to_hosts (migration + service)', () => {
    const mig = read('supabase/migrations/20261223191333_qa_pass9_fixes.sql');
    expect(mig).toContain('v_discoverable boolean := coalesce(p_is_discoverable, v_visible);');
    expect(mig).toContain('is_visible_to_hosts, is_discoverable)');
    expect(mig).toContain('v_visible, v_discoverable)');
    expect(mig).toContain('REVOKE ALL ON FUNCTION public.create_group(');
    expect(mig).toContain('FROM PUBLIC, anon;');

    const gs = read('services/groupService.ts');
    expect(gs).toContain("'is_discoverable'");
    expect(gs).toContain('p_is_discoverable: g.is_discoverable ?? g.is_visible_to_hosts ?? true');
  });

  it('3. P2: recordSwipeAction and acceptInterestCard preserve listing_id; room labels & Listing links present', async () => {
    sb.rpcResult.record_swipe = { data: { id: 'ic-rev', action: 'like', listing_id: 'lst-123' }, error: null };
    sb.fromResult.matches = { data: { id: 'm-1', listing_id: 'lst-123' }, error: null };
    await recordSwipeAction('host-1', 'renter-1', 'like', 88, 'lst-123');
    expect(sb.rpcCalls[0]).toEqual({
      fn: 'record_swipe',
      args: { p_recipient_id: 'renter-1', p_action: 'like', p_score: 88, p_listing_id: 'lst-123' },
    });

    sb.rpcCalls = [];
    await acceptInterestCard('host-1', 'card-1', 'renter-1', { listingId: 'lst-999' });
    expect(sb.rpcCalls[0]).toEqual({
      fn: 'record_swipe',
      args: { p_recipient_id: 'renter-1', p_action: 'like', p_listing_id: 'lst-999' },
    });

    expect(roomChoiceSummary(['r2'], [
      { id: 'r1', listing_id: 'l1', position: 0, label: 'Room A', rent: 1400, size_sqft: null, notes: null, private_bath: false, available_date: null, photo_urls: [], status: 'open', rented_at: null },
      { id: 'r2', listing_id: 'l1', position: 1, label: 'Room B', rent: 1650, size_sqft: null, notes: null, private_bath: false, available_date: null, photo_urls: [], status: 'open', rented_at: null },
    ])).toBe('Room B ($1,650/mo)');

    const wc = read('screens/web/WebChatScreen.tsx');
    expect(wc).toContain('testID="chat-listing-link"');
    expect(wc).toContain('WebListingDetail');
    expect(wc).toContain('fetchRoomLabelForListingUsers');

    const wm = read('screens/web/WebMessagesScreen.tsx');
    expect(wm).toContain('testID="messages-listing-link"');
    expect(wm).toContain('WebListingDetail');
    expect(wm).toContain('fetchRoomLabelForListingUsers');

    const mi = read('screens/web/WebMyInterestsScreen.tsx');
    expect(mi).toContain('fetchMyRoomLabelsByListing');

    const mig = read('supabase/migrations/20261223191333_qa_pass9_fixes.sql');
    expect(mig).toContain('p_listing_id uuid DEFAULT NULL::uuid');
    expect(mig).toContain('INSERT INTO public.interest_cards (sender_id, recipient_id, action, compatibility_score, listing_id)');
  });

  it('4. P2: WebActivityFeed supports group_declined, real match names, and clickable deep-links', () => {
    expect(isGenericMatchBody('You matched with someone!')).toBe(true);
    expect(isGenericMatchBody('You matched with Maya!')).toBe(false);

    const matchEv = mapNotificationToFeedEvent({
      id: 'n1',
      user_id: 'u1',
      type: 'match',
      title: 'New Match!',
      body: 'You matched with someone!',
      data: { match_id: 'm-42', other_user_id: 'u2', other_user_name: 'Maya Lin' },
      read: false,
      created_at: '2026-12-23T19:00:00Z',
    });
    expect(matchEv.eventType).toBe('new_match');
    expect(matchEv.body).toBe('You matched with Maya Lin!');
    expect(matchEv.actionUrl).toBe('/match/m-42');
    expect(resolveActivityAction(matchEv.actionUrl, matchEv.metadata)).toEqual({
      route: 'WebChat',
      params: { matchId: 'm-42' },
    });

    const declinedEv = mapNotificationToFeedEvent({
      id: 'n2',
      user_id: 'u1',
      type: 'group_declined',
      title: 'Invite declined',
      body: 'Alex declined your invite',
      data: { group_id: 'g-99' },
      read: false,
      created_at: '2026-12-23T19:00:00Z',
    });
    expect(declinedEv.eventType).toBe('group_declined');
    expect(resolveActivityAction(declinedEv.actionUrl, declinedEv.metadata)).toEqual({
      route: 'WebGroupInfo',
      params: { id: 'g-99', groupId: 'g-99' },
    });

    expect(resolveActivityAction('rhome://chat/m-77')).toEqual({
      route: 'WebChat',
      params: { matchId: 'm-77' },
    });
    expect(resolveActivityAction('/l/lst-5')).toEqual({
      route: 'WebListingDetail',
      params: { listingId: 'lst-5' },
    });

    const mig = read('supabase/migrations/20261223191333_qa_pass9_fixes.sql');
    expect(mig).toContain("'You matched with ' || v_recipient_name || '!'");
    expect(mig).toContain("'group_declined'");
    expect(mig).not.toMatch(/other_user_name.*(?:age|birthday|occupation|gender|zodiac)/i);

    const af = read('screens/web/WebActivityFeedScreen.tsx');
    expect(af).toContain('resolveActivityAction');
    expect(af).toContain('group_declined:');
  });

  it('5. P2: sendGroupMessage returns saved row for immediate optimistic reconciliation', async () => {
    const saved = await sendGroupMessage('u1', 'g1', 'Hello group!');
    expect(saved).toMatchObject({
      id: 'gm-1',
      groupId: 'g1',
      senderId: 'u1',
      content: 'hi',
    });

    const wc = read('screens/web/WebChatScreen.tsx');
    expect(wc).toContain('const savedGroupMsg = await sendGroupMessage(user.id, chatGroupId, text);');
    expect(wc).toContain('const hasReal = curr.some(m => m.id === row.id);');

    const wm = read('screens/web/WebMessagesScreen.tsx');
    expect(wm).toContain('const savedGroupMsg = await sendGroupMessage(user.id, activeGroupId, text);');
    expect(wm).toContain('const hasReal = curr.some((m) => m.id === row.id);');
  });

  it('6. P2: premature DM read receipts are suppressed for pending invite cards and unread inbox rows', () => {
    const msgs = [
      { id: 'm1', sender_id: 'u2', message_type: 'group_invite', metadata: { inviteId: 'inv-1' } },
    ];
    expect(hasUnresolvedPendingInvite(msgs, 'u1', { 'inv-1': 'pending' })).toBe(true);
    expect(hasUnresolvedPendingInvite(msgs, 'u1', {})).toBe(true);
    expect(hasUnresolvedPendingInvite(msgs, 'u1', { 'inv-1': 'accepted' })).toBe(false);
    expect(hasUnresolvedPendingInvite(msgs, 'u1', { 'inv-1': 'declined' })).toBe(false);
    expect(hasUnresolvedPendingInvite(msgs, 'u1', { 'inv-1': 'pending' }, new Set(['m1']))).toBe(false);
    // Outgoing invite sent by viewer does not block marking thread read
    expect(hasUnresolvedPendingInvite([{ id: 'm1', sender_id: 'u1', message_type: 'group_invite', metadata: { inviteId: 'inv-1' } }], 'u1', { 'inv-1': 'pending' })).toBe(false);

    const wc = read('screens/web/WebChatScreen.tsx');
    expect(wc).toContain('!inviteStatusesReady || hasPendingInviteCard || !isTabVisible()');
    expect(wc).toContain("incoming.message_type !== 'group_invite' && !pendingInviteRef.current");

    const wm = read('screens/web/WebMessagesScreen.tsx');
    expect(wm).toContain('!canMarkActiveChatRead || !inviteStatusesReady || hasPendingInviteCard');
    expect(wm).toContain('if (first && (first.unreadCount || 0) > 0) return null;');
  });
});
