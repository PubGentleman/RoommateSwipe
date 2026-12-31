import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { SIGNED_OUT_PUBLIC_ROUTES, isSignedOutPublicRoute } from '../navigation/signedOutRoutes';
import { resolveRedirectTarget, savePendingRedirect, consumePendingRedirect, clearPendingRedirect } from '../utils/pendingRedirect';
import { countListingInquiries } from '../utils/hostInbox';
import { finishAccountDeletion, storeAccountDeletedNotice, consumeAccountDeletedNotice } from '../utils/postDeleteNotice';
import { parseLocalDate } from '../utils/dateUtils';
import { endSentence } from '../utils/displayName';
import { sumUnread } from '../utils/sidebarStats';

const read = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');

describe('Pass 12 (qa12) fixes (12/23/2026)', () => {
  beforeEach(() => { clearPendingRedirect(); consumeAccountDeletedNotice(); });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('1. lets signed-out visitors open WebJoinTeam and aliases /join-team/:id to /team/join/:id on web', () => {
    expect(isSignedOutPublicRoute('WebJoinTeam')).toBe(true);
    expect(isSignedOutPublicRoute('WebReferralInvite')).toBe(true);
    expect(SIGNED_OUT_PUBLIC_ROUTES).toContain('WebJoinTeam');
    const app = read('App.tsx');
    expect(app).toContain("WebJoinTeam: 'team/join/:inviteId'");
    expect(app).toMatch(/rawPathname\.match\(\/\^\\\/join-team\\\//);
    expect(app).toContain("normalized = '/team/join/' + teamMatch[1] + query");
    expect(resolveRedirectTarget('/join-team/abc')).toEqual({ screen: 'WebJoinTeam', params: { inviteId: 'abc' } });
    expect(resolveRedirectTarget('/team/join/abc')).toEqual({ screen: 'WebJoinTeam', params: { inviteId: 'abc' } });
    expect(resolveRedirectTarget('/invite/RHOME-TEST12')).toEqual({ screen: 'WebReferralInvite', params: { code: 'RHOME-TEST12' } });
  });

  it('1b. AuthGate keeps the requested page as ?redirect= when sending visitors to Log in / Create an account', () => {
    const gate = read('screens/web/WebSignedOutGateScreen.tsx');
    expect(gate).toContain('savePendingRedirect(here)');
    expect(gate).toContain('navigation.navigate(key, redirect ? { redirect } : undefined)');
    expect(gate).not.toContain("const go = (key: string) => { try { navigation.navigate(key); }");
    expect(savePendingRedirect('/team/join/abc')).toBe('/team/join/abc');
    expect(consumePendingRedirect()).toBe('/team/join/abc');
    expect(savePendingRedirect('https://evil.example/x')).toBeNull();
  });

  it('2. does not count the host reverse swipe cards as listing inquiries (2 renters, not 3 / 150%)', () => {
    const HOST = 'host-1';
    const cards = [
      { listing_id: 'L1', sender_id: 'renterA', recipient_id: HOST, action: 'like' },
      { listing_id: 'L1', sender_id: 'renterB', recipient_id: HOST, action: 'like' },
      // host accepted both: reverse cards carry the listing_id too
      { listing_id: 'L1', sender_id: HOST, recipient_id: 'renterA', action: 'like' },
      { listing_id: 'L1', sender_id: HOST, recipient_id: 'renterB', action: 'like' },
    ];
    const matches = [
      { listing_id: 'L1', user_id_1: 'renterA', user_id_2: HOST },
      { listing_id: 'L1', user_id_1: HOST, user_id_2: 'renterB' },
    ];
    const counts = countListingInquiries(HOST, cards, matches);
    expect(counts).toEqual({ L1: 2 });
    expect(((counts.L1 / 2) * 100).toFixed(1)).toBe('100.0');
    // passes and cards addressed to someone else are not inquiries
    expect(countListingInquiries(HOST, [{ listing_id: 'L2', sender_id: 'r1', recipient_id: HOST, action: 'pass' }], [])).toEqual({});
    expect(countListingInquiries(HOST, [{ listing_id: 'L3', sender_id: 'r1', recipient_id: 'other', action: 'like' }], [])).toEqual({});
    // legacy rows without recipient/action still count; contact-host threads still count
    expect(countListingInquiries(HOST, [{ listing_id: 'L4', sender_id: 'r1' }], [{ listing_id: 'L4', user_id_1: 'r2', user_id_2: HOST }])).toEqual({ L4: 2 });
    expect(read('screens/web/WebMyListingsScreen.tsx')).toContain("select('listing_id, sender_id, recipient_id, action')");
  });

  it('3. sends every settings delete flow straight to /login on web and keeps restore-deadline wording', () => {
    const replace = vi.fn();
    vi.stubGlobal('window', { location: { pathname: '/settings/privacy-security', replace }, sessionStorage: undefined });
    const nav = vi.fn();
    const msg = finishAccountDeletion(nav, new Date('2026-12-23T20:00:00Z'));
    expect(replace).toHaveBeenCalledWith('/login');
    expect(nav).not.toHaveBeenCalled();
    expect(msg).toContain('You can restore it by signing back in by January 22, 2027 (within 30 days).');
    expect(msg.toLowerCase()).not.toContain('purge');
    expect(consumeAccountDeletedNotice()).toBe(msg);
    for (const f of [
      'screens/web/WebSettingsScreen.tsx', 'screens/web/WebPrivacySecurityScreen.tsx',
      'screens/web/company/WebCompanySettingsScreen.tsx', 'screens/web/agent/WebAgentSettingsScreen.tsx',
    ]) {
      expect(read(f), f).toContain('finishAccountDeletion(');
    }
    expect(read('screens/web/WebLoginScreen.tsx')).toContain('consumeAccountDeletedNotice()');
    expect(typeof storeAccountDeletedNotice).toBe('function');
  });

  it('4. formats date-only move-in dates as local calendar dates (2027-01-01 stays Jan 1)', () => {
    const d = parseLocalDate('2027-01-01')!;
    expect(d.getFullYear()).toBe(2027);
    expect(d.getMonth()).toBe(0);
    expect(d.getDate()).toBe(1);
    const src = read('screens/web/WebGroupMatchesScreen.tsx');
    expect(src).toContain("import { parseLocalDate } from '../../utils/dateUtils';");
    const fmt = src.slice(src.indexOf('const fmtMoveIn'), src.indexOf('function mapPiGroup'));
    expect(fmt).toContain('parseLocalDate(iso)');
    expect(fmt).not.toContain('new Date(iso)');
    const until = src.slice(src.indexOf('const daysUntil'), src.indexOf('const fmtBudget'));
    expect(until).toContain('parseLocalDate(iso)');
  });

  it('5. marks a sent interest as Matched when a mutual match exists', () => {
    const src = read('screens/web/WebMyInterestsScreen.tsx');
    expect(src).toContain("c.recipient_id && matchedIds.has(String(c.recipient_id)) && (c.status || 'pending') === 'pending'");
    expect(src).toContain("? 'matched'");
    expect(src).toContain("p.status === 'accepted' || p.status === 'matched'");
  });

  it('6. sidebar Messages badge counts unread messages across the same inbox as /messages (incl. group chats)', () => {
    const src = read('services/sidebarService.ts');
    expect(src).toContain('getGroupConversations');
    expect(src).toContain('return orNull(unreadAcrossInbox(userId, false));');
    expect(src).toContain('orNull(unreadAcrossInbox(user.id, true))');
    // Closer 1 + Brainstorm 2 = 3 unread messages in 2 threads
    expect(sumUnread([{ unreadCount: 1 }, { unreadCount: 2 }])).toBe(3);
    expect(read('components/web/SidebarPanel.tsx')).toContain("it.key === 'Messages' || it.key === 'WebMessages'");
  });

  it('7. dissolved / missing group info shows the inline state without duplicate toasts', () => {
    const src = read('screens/web/WebGroupInfoScreen.tsx');
    expect(src).toContain('if (/group not found/i.test(msg)) setDetails(null);');
    expect(src).not.toContain("notify(e?.message || 'Could not load group');");
    expect(src).toContain('Group not found</Text>');
  });

  it('8. never doubles the period after a name ending in "."', () => {
    expect(endSentence('You liked [TEST] Brainstorm R.')).toBe('You liked [TEST] Brainstorm R.');
    expect(endSentence('You liked [TEST] Brainstorm R')).toBe('You liked [TEST] Brainstorm R.');
    expect(endSentence('You passed on Sam R..')).toBe('You passed on Sam R.');
    expect(endSentence("It's a match!")).toBe("It's a match!");
    expect(endSentence('')).toBe('');
    expect(read('screens/web/WebRoommatesScreen.tsx')).not.toContain('testID="undo-bar"');
    expect(endSentence('You liked Jane P.')).toBe('You liked Jane P.');
    expect(read('screens/web/WebGroupSwipeScreen.tsx')).toContain('<RenterGroupDeckCard');
  });

  it('9. hides boost prices and payment wording while TOP_UPS is off', () => {
    const boost = read('screens/web/WebListingBoostScreen.tsx');
    expect(boost).toContain('{TOP_UPS_ENABLED ? (\n                      <Text style={{ fontSize: 28');
    expect(boost).toContain("'Paid boosts are coming soon. Any boost credits you already have can still be used.'");
    const packs = read('screens/web/WebBoostPacksScreen.tsx');
    expect(packs).toContain('<Text style={s.packPrice}>Coming soon</Text>');
    expect(packs).toContain('{TOP_UPS_ENABLED && pack.discount > 0 ? (');
    expect(packs).toContain('Boost pack purchases are coming soon.');
  });

  it('bonus: /login hero drops "Verified renters" while the selfie check is off', () => {
    const src = read('screens/web/WebLoginScreen.tsx');
    expect(src).toContain('SELFIE_CHECK_ACTIVE\n    ? { icon: \'shield\', title: \'Verified renters\'');
    expect(src).toContain("title: 'You decide who you meet'");
  });
});
