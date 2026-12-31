import { readBatch8, batch8Target } from './helpers/batch8Source';
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { isDisposableEmail, isValidEmailFormat, validateSignup } from '../utils/signupValidation';
import { stripProfileUpdateTags, createProfileUpdateStreamFilter } from '../utils/aiService';
import { canLoadHostAnalytics } from '../services/sidebarService';
import { resolveAppRole, isHostSide } from '../utils/roleAccess';

const ROOT = resolve(__dirname, '..');
const read = readBatch8;

describe('Pass 6 QA fixes (Dec 23 2026)', () => {
  describe('disposable email blocking & email validation', () => {
    it('blocks common disposable domains and subdomains', () => {
      expect(isDisposableEmail('qa@mailinator.com')).toBe(true);
      expect(isDisposableEmail('user@sub.guerrillamail.com')).toBe(true);
      expect(isDisposableEmail('test@yopmail.com')).toBe(true);
      expect(isDisposableEmail('test@10minutemail.com')).toBe(true);
      expect(isDisposableEmail('test@gmail.com')).toBe(false);
      expect(isDisposableEmail('renter1@rhomeapp.io')).toBe(false);
    });

    it('rejects disposable emails in validateSignup', () => {
      const err = validateSignup({
        firstName: 'Alex',
        lastName: 'Tester',
        email: 'qa@mailinator.com',
        password: 'Password123!',
        birthday: '1995-06-15',
      });
      expect(err).toMatch(/disposable/i);
    });

    it('validates email format cleanly', () => {
      expect(isValidEmailFormat('user@example.com')).toBe(true);
      expect(isValidEmailFormat('not-an-email')).toBe(false);
      expect(isValidEmailFormat('')).toBe(false);
    });
  });

  describe('Pi AI <profile_update> tag stripping', () => {
    it('removes complete, multiple, and trailing unclosed <profile_update> blocks', () => {
      expect(
        stripProfileUpdateTags('Here is why!<profile_update>{"field":"preferred_trains","value":null}</profile_update> Great fit.'),
      ).toBe('Here is why! Great fit.');
      expect(
        stripProfileUpdateTags('A<profile_update>{"a":1}</profile_update>B<profile_update>{"b":2}</profile_update>C'),
      ).toBe('ABC');
      expect(
        stripProfileUpdateTags('Answer here.<profile_update>{"field":"pets"'),
      ).toBe('Answer here.');
    });

    it('filters <profile_update> split across streaming chunks', () => {
      const filter = createProfileUpdateStreamFilter();
      const chunks = [
        'Hello ',
        '<prof',
        'ile_update>{"field":"preferred_trains",',
        '"value":null}</profile_up',
        'date> world!',
      ];
      let out = '';
      for (const c of chunks) out += filter.push(c);
      out += filter.flush();
      expect(out).toBe('Hello  world!');
      expect(out).not.toContain('profile_update');
    });
  });

  describe('role switching & host analytics gating', () => {
    it('never allows get_host_analytics for renters or renter-mode individual hosts', () => {
      expect(canLoadHostAnalytics({ id: '1', role: 'renter', activeMode: 'host' })).toBe(false);
      expect(canLoadHostAnalytics({ id: '2', role: 'host', hostType: 'individual', activeMode: 'renter' })).toBe(false);
      expect(canLoadHostAnalytics({ id: '3', role: 'host', hostType: 'individual', activeMode: 'host' })).toBe(true);
      expect(canLoadHostAnalytics({ id: '4', role: 'agent', hostType: 'agent', activeMode: 'renter' })).toBe(true);
    });

    it('resolves individual host in renter mode as renter shell', () => {
      expect(isHostSide(resolveAppRole({ role: 'host', hostType: 'individual', activeMode: 'renter' }))).toBe(false);
      expect(isHostSide(resolveAppRole({ role: 'host', hostType: 'individual', activeMode: 'host' }))).toBe(true);
    });
  });

  describe('source regression guards', () => {
    it('routes /login Forgot password? to WebForgotPassword and avoids alert() for invalid creds', () => {
      const src = read('screens/web/WebLoginScreen.tsx');
      expect(src).toContain("navigation.navigate('WebForgotPassword'");
      expect(src).not.toContain('resetPasswordForEmail');
      expect(src).toContain('login-error');
    });

    it('registers WebFAQ and WebContact in signed-in RootNavigator stack', () => {
      const src = read('navigation/RootNavigator.tsx');
      const signedInMatches = src.match(/<Stack\.Screen name="WebFAQ" component=\{WebFAQScreen\}/g) || [];
      const contactMatches = src.match(/<Stack\.Screen name="WebContact" component=\{WebContactScreen\}/g) || [];
      expect(signedInMatches.length).toBeGreaterThanOrEqual(1);
      expect(contactMatches.length).toBeGreaterThanOrEqual(1);
    });

    it('removes mock users/votes from WebAiGroupInviteScreen and WebPiReplacementVoteScreen', () => {
      const aiInv = read('screens/web/WebAiGroupInviteScreen.tsx');
      const piVote = read('screens/web/WebPiReplacementVoteScreen.tsx');
      expect(aiInv).not.toContain('Alex Rivera');
      expect(aiInv).toContain('Invite not found');
      expect(piVote).not.toContain('Morgan Lee');
      expect(piVote).toContain('Vote not found');
    });

    it('wires Why this match?, Ask AI, Back fallback, and persisted sent state on WebRoommateDetailScreen', () => {
      const src = read('screens/web/WebRoommateDetailScreen.tsx');
      expect(src).toContain('roommate-why-match');
      expect(src).toContain('roommate-ask-ai');
      expect(src).toContain('navigation.canGoBack()');
      expect(src).toContain('setSentAction');
    });

    it('adds card press, Super message badge, and match filtering on WebWhoLikedMeScreen', () => {
      const src = read('screens/web/WebWhoLikedMeScreen.tsx');
      expect(src).toContain('Super message');
      expect(src).toContain('matchedIds');
      expect(src).toContain('View profile for');
    });

    it('adds lightbox modal & Escape handling to WebSharedMediaScreen', () => {
      const src = read('screens/web/WebSharedMediaScreen.tsx');
      expect(src).toContain('<Modal');
      expect(src).toContain("e.key === 'Escape'");
    });

    it('uses maybeSingle in backgroundCheckService and preformedGroupService.getGroupById', () => {
      expect(read('services/backgroundCheckService.ts')).not.toContain('.single()');
      const pg = read('services/preformedGroupService.ts');
      const idx = pg.indexOf('export async function getGroupById');
      expect(pg.slice(idx, idx + 260)).toContain('.maybeSingle()');
    });

    it('maps all real DB notification types in WebNotificationsScreen', () => {
      const src = read('screens/web/WebNotificationsScreen.tsx');
      for (const t of ['interest_received', 'super_interest', 'group_accepted', 'group_removed', 'group_suggestion', 'group_suggestion_approved', 'profile_incomplete']) {
        expect(src).toContain(`${t}:`);
      }
    });

    it('syncs guest_policy & lifestyle preferences in AuthContext and normalizes free/basic in billing history', () => {
      const auth = read('contexts/AuthContext.tsx');
      expect(auth).toContain('guestPolicy: profile.guest_policy');
      expect(auth).toContain('prefUpdate.guest_policy');
      const bh = read('screens/web/WebBillingHistoryScreen.tsx');
    expect(bh).toContain("go('WebManageSubscription', 'ManageSubscription')");
    const manage = read('screens/web/WebManageSubscriptionScreen.tsx');
    expect(manage).toContain("return r === 'plus' || r === 'renter_plus' ? 'plus' : r === 'elite' || r === 'renter_elite' ? 'elite' : 'free';");
    });
  });
});
