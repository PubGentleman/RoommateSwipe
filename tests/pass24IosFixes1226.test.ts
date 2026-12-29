import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  parseNativeDeepLink,
  normalizeNativeDeepLinkPath,
  getNativeDeepLinkNavigationArgs,
  savePendingNativeDeepLink,
  peekPendingNativeDeepLink,
  consumePendingNativeDeepLink,
  subscribePendingNativeDeepLink,
} from '../utils/nativeDeepLink';
import { appendMessageDedup, dedupeMessages, isOptimisticMessageId } from '../utils/messageDedup';
import { getHostPlanSummaryText } from '../utils/hostPlanSummary';

const ROOT = path.resolve(__dirname, '..');
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

describe('Pass 24 native iOS fixes', () => {
  beforeEach(() => {
    consumePendingNativeDeepLink();
  });

  it('1. Native deep link parsing, normalization (with or without leading slash), and queuing', () => {
    const listingId = '0bb44595-c50e-44b9-99f3-a4d28db733c8';

    // Full URLs
    expect(parseNativeDeepLink(`rhome://l/${listingId}`)).toEqual({ kind: 'listing', listingId });
    expect(parseNativeDeepLink(`https://rhomeapp.io/l/${listingId}`)).toEqual({ kind: 'listing', listingId });
    expect(parseNativeDeepLink(`https://www.rhomeapp.io/l/${listingId}`)).toEqual({ kind: 'listing', listingId });

    // Bare paths without leading slash (as React Navigation strips rhome://)
    expect(parseNativeDeepLink(`l/${listingId}`)).toEqual({ kind: 'listing', listingId });
    expect(parseNativeDeepLink(`/l/${listingId}`)).toEqual({ kind: 'listing', listingId });

    // Group invite accept
    expect(parseNativeDeepLink('rhome://groups/accept?code=1a431a6b03')).toEqual({ kind: 'group_invite', code: '1A431A6B03' });
    expect(parseNativeDeepLink('groups/accept?code=1A431A6B03')).toEqual({ kind: 'group_invite', code: '1A431A6B03' });
    expect(parseNativeDeepLink('/groups/accept?inviteCode=abc123')).toEqual({ kind: 'group_invite', code: 'ABC123' });
    expect(parseNativeDeepLink('rhome://groups/accept')).toEqual({ kind: 'groups_list' });
    expect(parseNativeDeepLink('rhome://join/1a431a6b03')).toEqual({ kind: 'group_invite', code: '1A431A6B03' });

    // Auth links & UUID group-invite ignored
    expect(parseNativeDeepLink('rhome://auth/verify?token=xyz')).toBeNull();
    expect(parseNativeDeepLink('rhome://auth/reset-password?token=xyz')).toBeNull();
    expect(parseNativeDeepLink(`rhome://group-invite/${listingId}`)).toBeNull();

    // Normalization for getStateFromPath
    expect(normalizeNativeDeepLinkPath(`l/${listingId}`)).toBe(`/Explore/ExploreMain?viewListingId=${listingId}`);
    expect(normalizeNativeDeepLinkPath('groups/accept?code=1a431a6b03')).toBe('/join/1A431A6B03');
    expect(normalizeNativeDeepLinkPath('groups/accept')).toBe('/GroupsList');

    // Navigation args
    expect(getNativeDeepLinkNavigationArgs({ kind: 'listing', listingId })).toEqual([
      'Main',
      { screen: 'Explore', params: { screen: 'ExploreMain', params: { viewListingId: listingId } } },
    ]);
    expect(getNativeDeepLinkNavigationArgs({ kind: 'group_invite', code: '1A431A6B03' })).toEqual([
      'Main',
      { screen: 'Groups', params: { screen: 'GroupInviteAccept', params: { inviteCode: '1A431A6B03', code: '1A431A6B03' } } },
    ]);

    // Queue + subscriber notification for cold/warm start
    let notified: any = null;
    const unsub = subscribePendingNativeDeepLink((t) => { notified = t; });
    savePendingNativeDeepLink({ kind: 'listing', listingId });
    expect(notified).toEqual({ kind: 'listing', listingId });
    expect(peekPendingNativeDeepLink()).toEqual({ kind: 'listing', listingId });
    expect(consumePendingNativeDeepLink()).toEqual({ kind: 'listing', listingId });
    expect(peekPendingNativeDeepLink()).toBeNull();
    unsub();

    // App.tsx and RootNavigator.tsx wiring
    const appTsx = read('App.tsx');
    expect(appTsx).toContain("...(Platform.OS === 'web' ? { WebListingDetail: 'l/:listingId' } : {})");
    expect(appTsx).toContain("...(Platform.OS === 'web' ? { WebAcceptGroupInvite: 'groups/accept' } : {})");
    expect(appTsx).toContain('savePendingNativeDeepLink(nativeTarget)');

    const rootNav = read('navigation/RootNavigator.tsx');
    expect(rootNav).toContain('consumePendingNativeDeepLink');
    expect(rootNav).toContain('getNativeDeepLinkNavigationArgs');
    expect(rootNav).toContain("routeNames.includes('Main')");
  });

  it('2. Message deduplication replaces optimistic rows and blocks realtime/send-response duplicates', () => {
    expect(isOptimisticMessageId('temp-1')).toBe(true);
    expect(isOptimisticMessageId('msg_1735000000000')).toBe(true);
    expect(isOptimisticMessageId('voice-1735000000000')).toBe(true);
    expect(isOptimisticMessageId('0bb44595-c50e-44b9-99f3-a4d28db733c8')).toBe(false);

    // Same server ID arriving from both realtime INSERT and sendSupabaseMessage response
    const serverMsg = {
      id: 'srv-1',
      senderId: 'user-ios1',
      text: '[TEST] ios1 dedup check',
      timestamp: '2026-12-26T22:00:00.000Z',
      read: false,
    };
    const afterRealtime = appendMessageDedup([], serverMsg);
    const afterSendResponse = appendMessageDedup(afterRealtime, { ...serverMsg, read: false });
    expect(afterSendResponse).toHaveLength(1);
    expect(afterSendResponse[0].id).toBe('srv-1');

    // Optimistic local msg_* replaced in-place by real server UUID
    const optimisticMsg = {
      id: 'msg_1766786400000',
      senderId: 'user-ios1',
      text: 'Hello Wren!',
      timestamp: '2026-12-26T22:00:01.000Z',
    };
    const realMsg = {
      id: 'srv-2',
      senderId: 'user-ios1',
      text: 'Hello Wren!',
      timestamp: '2026-12-26T22:00:02.000Z',
    };
    const replaced = appendMessageDedup([optimisticMsg], realMsg);
    expect(replaced).toHaveLength(1);
    expect(replaced[0].id).toBe('srv-2');

    // Voice optimistic replaced cleanly
    const optVoice = {
      id: 'voice-1766786400000',
      senderId: 'user-ios1',
      message_type: 'voice',
      timestamp: '2026-12-26T22:00:01.000Z',
    };
    const srvVoice = {
      id: 'srv-voice-1',
      senderId: 'user-ios1',
      message_type: 'voice',
      timestamp: '2026-12-26T22:00:03.000Z',
    };
    expect(appendMessageDedup([optVoice], srvVoice)).toEqual([srvVoice]);

    // Different sender with same text is NOT collapsed
    const otherSenderMsg = { ...realMsg, id: 'srv-3', senderId: 'user-web1' };
    expect(appendMessageDedup([optimisticMsg], otherSenderMsg)).toHaveLength(2);

    // Full list dedupeMessages removes local temp copies matching server rows
    const loaded = dedupeMessages([optimisticMsg, serverMsg, realMsg, { ...serverMsg }]);
    expect(loaded.map(m => m.id)).toEqual(['srv-1', 'srv-2']);

    // ChatScreen uses appendMessageDedup & dedupeMessages and captures real group send IDs
    const chat = read('screens/shared/ChatScreen.tsx');
    expect(chat).toContain("import { appendMessageDedup, dedupeMessages } from '../../utils/messageDedup';");
    expect(chat).toContain('setMessages(prev => appendMessageDedup(prev, newMessage));');
    expect(chat).toContain('setMessages(dedupeMessages(loadedMessages));');
    expect(chat).toContain('sentGroupMsg = await sendGroupMessage(');
    expect(chat).toContain('id: sentGroupMsg?.id ||');
    expect(chat).not.toContain('setMessages(prev => [...prev, newMessage]);');
  });

  it('3. ExploreScreen renders interest & confirmation sheets inline inside showPropertyDetail Modal on iOS', () => {
    const explore = read('screens/renter/ExploreScreen.tsx');
    expect(explore).toContain('{/* In-modal overlays so iOS UIKit never drops stacked sibling <Modal> sheets */}');
    expect(explore).toContain('const isDetailModalOpen = showPropertyDetail && selectedProperty != null;');
    expect(explore).toContain('{!(showPropertyDetail && selectedProperty != null) ? (\n        <InterestConfirmationModal');

    for (const rel of [
      'components/InterestConfirmationModal.tsx',
      'components/rooms/RoomInterestSheet.tsx',
      'components/wholeApartment/ApartmentInquirySheet.tsx',
    ]) {
      expect(read(rel), rel).toContain('inline?: boolean;');
    }
  });

  it('4. HostDashboardScreen hides free-tier upgrade subtitle while BETA_MODE is true', () => {
    const monthlyPriceLabel = (k: string) => `$${k}`;
    const isFreePlan = (p?: string | null) => !p || p === 'free';

    // Hidden during BETA_MODE
    expect(getHostPlanSummaryText({ plan: 'free', isAgent: false, isCompany: false, activeCount: 1, betaMode: true, isFreePlan, monthlyPriceLabel })).toBeNull();
    expect(getHostPlanSummaryText({ plan: 'free', isAgent: true, isCompany: false, activeCount: 1, betaMode: true, isFreePlan, monthlyPriceLabel })).toBeNull();
    expect(getHostPlanSummaryText({ plan: 'company_free', isAgent: false, isCompany: true, activeCount: 1, betaMode: true, isFreePlan, monthlyPriceLabel })).toBeNull();

    // Paid plan labels still display during BETA_MODE
    expect(getHostPlanSummaryText({ plan: 'starter', isAgent: false, isCompany: false, activeCount: 2, betaMode: true, isFreePlan, monthlyPriceLabel })).toBe('Host Starter \u00B7 $starter');

    // Shown again when BETA_MODE is off
    expect(getHostPlanSummaryText({ plan: 'free', isAgent: false, isCompany: false, activeCount: 1, betaMode: false, isFreePlan, monthlyPriceLabel })).toBe('Free Plan \u00B7 Upgrade to unlock all features');
    expect(getHostPlanSummaryText({ plan: 'free', isAgent: true, isCompany: false, activeCount: 1, betaMode: false, isFreePlan, monthlyPriceLabel })).toBe('Agent Free \u00B7 Upgrade for more features');
    expect(getHostPlanSummaryText({ plan: 'company_free', isAgent: false, isCompany: true, activeCount: 1, betaMode: false, isFreePlan, monthlyPriceLabel })).toBe('Company Free \u00B7 Upgrade to unlock all features');

    // Wired in HostDashboardScreen
    expect(read('screens/host/HostDashboardScreen.tsx')).toContain('<HostDashboardD3');
    const dash = read('components/host/HostDashboardD3.tsx');
    expect(dash).toContain('loadHostPlanUsage(user)');
    expect(dash).toContain('testID="host-dashboard-plan-row"');
    expect(dash).not.toMatch(/Upgrade to unlock|Boosts off during beta/);
    expect(dash).not.toContain('Free Plan \u00B7 Upgrade to unlock all features');
  });
});
