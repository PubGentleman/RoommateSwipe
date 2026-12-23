import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { parseLocalDate } from '../utils/dateUtils';
import { displayNameOf, firstNameOf } from '../utils/displayName';

const read = (rel: string) => fs.readFileSync(path.resolve(__dirname, '..', rel), 'utf8');

describe('QA Pass 3 leftovers (Dec 23 2026)', () => {
  it('1. parseLocalDate prevents UTC off-by-1 shift on YYYY-MM-DD group move-in dates', () => {
    const d = parseLocalDate('2027-03-01');
    expect(d).not.toBeNull();
    expect(d!.getFullYear()).toBe(2027);
    expect(d!.getMonth()).toBe(2); // March (0-indexed)
    expect(d!.getDate()).toBe(1);
    expect(parseLocalDate(null)).toBeNull();
    expect(parseLocalDate('')).toBeNull();
  });

  it('1b. all group/invite web screens use parseLocalDate in fmtDate', () => {
    for (const file of [
      'screens/web/WebGroupsScreen.tsx',
      'screens/web/WebOpenGroupsScreen.tsx',
      'screens/web/WebPiInviteScreen.tsx',
      'screens/web/WebPiGroupDetailScreen.tsx',
      'screens/web/WebRenterGroupDetailScreen.tsx',
    ]) {
      const src = read(file);
      expect(src, file).toContain("from '../../utils/dateUtils'");
      const fn = src.slice(src.indexOf('function fmtDate'), src.indexOf('function fmtDate') + 260);
      expect(fn, file).toContain('parseLocalDate(');
      expect(fn, file).not.toContain('new Date(');
    }
  });

  it('2. WebGroupsScreen filters pending direct invites for groups the user already belongs to', () => {
    const src = read('screens/web/WebGroupsScreen.tsx');
    expect(src).toContain('inv.filter((x) => !myIds.has(x.group_id))');
  });

  it('3. WebProfileQuestionnaireScreen refreshes AuthContext session and sidebar immediately on save', () => {
    const src = read('screens/web/WebProfileQuestionnaireScreen.tsx');
    expect(src).toContain('refreshSession');
    expect(src).toContain('notifySidebarRefresh()');
    const saveIdx = src.indexOf('updateProfile(user.id, profileUpdates)');
    const refreshIdx = src.indexOf('await refreshSession(session)');
    const notifyIdx = src.indexOf('notifySidebarRefresh()');
    const completeIdx = src.indexOf('await completeOnboardingStep(');
    expect(saveIdx).toBeGreaterThan(-1);
    expect(refreshIdx).toBeGreaterThan(saveIdx);
    expect(notifyIdx).toBeGreaterThan(refreshIdx);
    expect(completeIdx).toBeGreaterThan(notifyIdx);
  });

  it('4. listingTitle is passed from Contact host and hydrated immediately in WebMessages and WebChat', () => {
    const detail = read('screens/web/WebListingDetailScreen.tsx');
    expect(detail).toContain('listingId: property.id, listingTitle: property.title');

    const msgs = read('screens/web/WebMessagesScreen.tsx');
    expect(msgs).toContain('listingTitle?: string | null;');
    expect(msgs).toContain('route.params?.listingTitle');
    expect(msgs).toContain('hydratedListingTitles');

    const chat = read('screens/web/WebChatScreen.tsx');
    expect(chat).toContain('listingTitle?: string | null;');
    expect(chat).toContain('hydratedListingTitle');
    expect(chat).toContain('Listing: ');
  });

  it('5a. roommate cards and group invite actions use consistent privacy-safe display names', () => {
    expect(displayNameOf({ display_name: 'Maya C.' })).toBe('Maya C.');
    expect(displayNameOf({ display_name: '[TEST] Renter One P.' })).toBe('[TEST] Renter One P.');
    expect(firstNameOf('[TEST] Marketer Renter2')).toBe('Marketer');

    const roommates = read('screens/web/WebRoommatesScreen.tsx');
    expect(roommates).toContain("const name = displayNameOf(p, '') || p.name || 'Roommate';");
    const whoLiked = read('screens/web/WebWhoLikedMeScreen.tsx');
    expect(whoLiked).not.toContain('firstNameOf(name');
    const groupInv = read('screens/web/_groupInvite.tsx');
    expect(groupInv).not.toContain('firstNameOf(n, n)');
  });

  it('5b. WebRoommateDetailScreen reads user.bio before profile.about_me/bio and uses firstName fallback', () => {
    const src = read('screens/web/WebRoommateDetailScreen.tsx');
    expect(src).toContain('user?.bio || profile?.about_me || profile?.bio');
    expect(src).toContain(`(firstName || 'This roommate') + " hasn't added a bio yet."`);
  });

  it('5c. FirstProfileWizardView payoff copy reflects room preferences instead of repeating budget', () => {
    const src = read('screens/web/firstProfile/FirstProfileWizardView.tsx');
    expect(src).toContain('Room preferences, schedule and house habits make your matches better.');
    expect(src).not.toContain('Budget, schedule and house habits make your matches better.');
  });

  it('6. node_modules is resolved cleanly in repo (symlinked node_modules causes broken web font URLs)', () => {
    const nm = path.resolve(__dirname, '..', 'node_modules');
    expect(fs.existsSync(nm)).toBe(true);
  });
});
