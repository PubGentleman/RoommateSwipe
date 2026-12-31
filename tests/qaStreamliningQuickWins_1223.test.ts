import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  formatRestoreDeadline,
  buildAccountDeletedNotice,
  storeAccountDeletedNotice,
  consumeAccountDeletedNotice,
} from '../utils/postDeleteNotice';
import {
  sanitizeRelativeRedirect,
  savePendingRedirect,
  consumePendingRedirect,
  clearPendingRedirect,
  resolveRedirectTarget,
} from '../utils/pendingRedirect';
import {
  inferConfirmVariant,
  subscribeConfirms,
  subscribePrompts,
  confirmAction,
  promptAction,
} from '../screens/web/_actions';

const read = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');

describe('Pass 9 streamlining quick wins (12/23/2026)', () => {
  beforeEach(() => {
    clearPendingRedirect();
    consumeAccountDeletedNotice();
  });

  it('1. redirects /preferences to /preferences/apartment in App.tsx linking ALIASES', () => {
    const app = read('App.tsx');
    expect(app).toContain("'/preferences': '/preferences/apartment'");
  });

  it('2. preselects Report a Bug from Settings and reads route param/query in WebContactScreen', () => {
    const settings = read('screens/web/WebSettingsScreen.tsx');
    expect(settings).toContain("go('WebContact', { subject: 'Report a Bug' })");
    const contact = read('screens/web/marketing/WebContactScreen.tsx');
    expect(contact).toContain('route?.params?.subject');
    expect(contact).toContain("URLSearchParams(window.location.search).get('subject')");
  });

  it('3. computes 30-day restore deadline without purge-date wording and redirects delete flows to /login', () => {
    const base = new Date('2026-12-23T18:00:00Z');
    const deadline = formatRestoreDeadline(base);
    expect(deadline).toContain('January 22, 2027');

    const notice = buildAccountDeletedNotice(base);
    expect(notice).toContain('January 22, 2027');
    expect(notice).toContain('within 30 days');
    expect(notice.toLowerCase()).not.toContain('permanently delete');
    expect(notice.toLowerCase()).not.toContain('purge');

    const stored = storeAccountDeletedNotice(base);
    expect(consumeAccountDeletedNotice()).toBe(stored);
    expect(consumeAccountDeletedNotice()).toBeNull();

    for (const f of [
      'screens/web/WebSettingsScreen.tsx',
      'screens/web/WebPrivacySecurityScreen.tsx',
      'screens/web/company/WebCompanySettingsScreen.tsx',
      'screens/web/agent/WebAgentSettingsScreen.tsx',
    ]) {
      expect(read(f)).toContain('storeAccountDeletedNotice');
    }
    expect(read('screens/web/WebLoginScreen.tsx')).toContain('consumeAccountDeletedNotice');
  });

  it('4. preserves /invite/:code and /join-team/:id safely across login/signup and rejects external redirects', () => {
    expect(sanitizeRelativeRedirect('https://evil.example/phish')).toBeNull();
    expect(sanitizeRelativeRedirect('//evil.example/phish')).toBeNull();
    expect(sanitizeRelativeRedirect('\\evil.example')).toBeNull();
    expect(sanitizeRelativeRedirect('team/join/1234')).toBe('/team/join/1234');
    expect(sanitizeRelativeRedirect('/invite/RHOME-TEST')).toBe('/invite/RHOME-TEST');

    expect(resolveRedirectTarget('/team/join/abc-123')).toEqual({ screen: 'WebJoinTeam', params: { inviteId: 'abc-123' } });
    expect(resolveRedirectTarget('/join-team/abc-123')).toEqual({ screen: 'WebJoinTeam', params: { inviteId: 'abc-123' } });
    expect(resolveRedirectTarget('/invite/RHOME-TEST')).toEqual({ screen: 'WebReferralInvite', params: { code: 'RHOME-TEST' } });

    savePendingRedirect('/join-team/TESTCODE');
    expect(consumePendingRedirect()).toBe('/join-team/TESTCODE');
    expect(consumePendingRedirect()).toBeNull();

    const refScreen = read('screens/web/WebReferralInviteScreen.tsx');
    expect(refScreen).toContain('label="Continue to Rhome"');
    expect(refScreen).toContain('savePendingRedirect');
    expect(read('screens/web/WebJoinTeamScreen.tsx')).toContain('savePendingRedirect');
    expect(read('screens/host/JoinTeamScreen.tsx')).toContain('savePendingRedirect');
    expect(read('navigation/RootNavigator.tsx')).toContain('consumePendingRedirect');
  });

  it('5. routes confirmAction/promptAction through WebConfirmHost pub/sub modal with zero direct window.confirm/prompt in web screens', async () => {
    expect(inferConfirmVariant('Delete this listing permanently?')).toBe('danger');
    expect(inferConfirmVariant('Leave this group?')).toBe('warning');
    expect(inferConfirmVariant('Switch to Host mode?')).toBe('info');

    const unsubC = subscribeConfirms((req) => req.resolve(true));
    expect(await confirmAction('Delete item?')).toBe(true);
    unsubC();

    const unsubP = subscribePrompts((req) => req.resolve(`edited:${req.defaultValue}`));
    expect(await promptAction('Rename search', 'Astoria')).toBe('edited:Astoria');
    unsubP();

    expect(read('contexts/ConfirmContext.tsx')).toContain('<WebConfirmHost />');
    expect(read('screens/web/WebManageSubscriptionScreen.tsx')).not.toContain('window.confirm(');
    expect(read('screens/web/WebMyListingsScreen.tsx')).not.toContain('window.confirm(');
    expect(read('screens/web/WebSavedSearchesScreen.tsx')).not.toContain('window.prompt(');
    expect(read('hooks/useModeActions.ts')).not.toContain('window.confirm(');
    expect(read('components/WebNavBar.tsx')).not.toContain('window.confirm(');
  });

  it('6. unifies /messages header with /WebChat and renders real photos on /group/:id/info', () => {
    const msgs = read('screens/web/WebMessagesScreen.tsx');
    expect(msgs).toContain('<SharedThreadHeader');
    expect(msgs).toContain('onProfile=');
    expect(read('components/messages/SharedThread.tsx')).toContain("testID={profileTestID || 'chat-view-profile'}");
    expect(msgs).toContain('!hasAnyPendingInvite');

    const grpInfo = read('screens/web/WebGroupInfoScreen.tsx');
    expect(grpInfo).toContain('PrivateRNImage');
    expect(grpInfo).toContain('m.photo ?');
  });

  it('7. keeps /explore Save listing heart explicitly visible with zIndex and opacity 1', () => {
    const explore = read('screens/web/WebExploreScreen.tsx');
    expect(explore).toContain('opacity: 1, zIndex: 2');
    expect(explore).toContain('explore-save-');
  });

  it('8. replaces stray "--" score badge with "New" on WebGroupMatchesScreen', () => {
    const gm = read('screens/web/WebGroupMatchesScreen.tsx');
    expect(gm).not.toContain("g.score ?? '--'");
    expect(gm).toContain("g.score ?? 'New'");
  });

  it('9. keeps RevenueCat/Stripe.js out of web bundle and validates invalid email on /contact independently of empty subject', () => {
    const rcWeb = read('lib/revenueCat.web.ts');
    expect(rcWeb).not.toMatch(/^import\s+\{/m);
    expect(rcWeb).toContain('isRevenueCatConfigured = (): boolean => false');
    const contact = read('screens/web/marketing/WebContactScreen.tsx');
    const emailIdx = contact.indexOf('Please enter a valid email address.');
    const fillIdx = contact.indexOf('Please fill out every field before sending.');
    expect(emailIdx).toBeGreaterThan(-1);
    expect(fillIdx).toBeGreaterThan(emailIdx);
  });

  it('10. shows busy spinner on Open Stripe portal and inline IG feedback/Clear on /verification', () => {
    const billing = read('screens/web/WebBillingHistoryScreen.tsx');
    expect(billing).toContain('portalLoading');
    expect(billing).toContain('Opening Stripe portal…');

    const verif = read('screens/web/WebVerificationScreen.tsx');
    expect(verif).toContain('testID="ig-feedback"');
    expect(verif).toContain('label="Clear"');
  });

  it('11. blocks hosts from RSVPing "Can\'t go" on their own events', () => {
    const ev = read('screens/web/WebEventDetailScreen.tsx');
    expect(ev).toContain('isEventHost');
    expect(ev).toContain('event-host-rsvp-guard');
    expect(ev).toContain("isEventHost && status === 'not_going'");
  });

  it('12. adds Drafts tab, direct Publish action, and renames Available -> Resume on My Listings', () => {
    const card = read('screens/web/host/_listingCard.tsx');
    expect(card).toContain("if (p.isDraft) return 'draft';");
    expect(card).toContain('>Publish<');
    expect(card).toContain('>Resume<');
    expect(card).not.toContain('>Available<');

    const ml = read('screens/web/WebMyListingsScreen.tsx');
    expect(ml).toContain("draft: 'Drafts'");
    expect(ml).toContain('publishDraft');
  });

  it('13. differentiates /l/:id room-listing CTAs into primary + outline', () => {
    const detail = read('screens/web/WebListingDetailScreen.tsx');
    expect(detail).toContain('variant={canPickRooms ? "outline" : "primary"}');
  });

  it('14. unifies marketing waitlist CTA label to "Join the Waitlist" with zero "Join the Beta"', () => {
    for (const f of [
      'screens/web/marketing/_shell.tsx',
      'screens/web/marketing/WebHowItWorksScreen.tsx',
    ]) {
      const content = read(f);
      expect(content).toContain('Join the Waitlist');
      expect(content).not.toContain('Join the Beta');
    }
    // Redesign Batch 3 (Dec 31 2026): About drops the waitlist band entirely.
    expect(read('screens/web/marketing/WebAboutScreen.tsx')).not.toMatch(/waitlist/i);
    // The /download SEO title is now "Get the app" (route unchanged).
    expect(read('utils/webSeo.ts')).toContain("WebDownload: t('Get the app'");
  });
});
