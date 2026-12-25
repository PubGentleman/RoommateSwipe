/**
 * Elon's residual 1 (Dec 2 2026): a paused (account_restricted / under_18) user must see the paused screen after a reload, driven by the
 * SERVER's flags on their own row (get_my_user), not by in-session state, and without any probe-able helper such as is_restricted(id).
 */
import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import fs from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import BirthdayGateScreen from '../screens/auth/BirthdayGateScreen';
import { isAccountPaused, needsBirthday } from '../utils/onboardingGate';
import { BIRTHDAY_GATE_COPY as COPY } from '../constants/birthdayGateCopy';

let current: any = null;
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ user: current, updateUser: () => {}, logout: async () => {} }) }));
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
vi.mock('../components/RhomeLogo', () => ({ RhomeLogo: () => null }));
vi.mock('../components/DatePickerModal', () => ({ DatePickerModal: () => null }));
vi.mock('../services/accountSetupService', () => ({ submitMyBirthday: async () => 'ok' }));

const read = (p: string) => fs.readFileSync(path.resolve(__dirname, '..', p), 'utf8');
const render = (user: any) => { current = user; return renderToStaticMarkup(<BirthdayGateScreen />).replace(/&#x27;/g, "'"); };
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

describe('isAccountPaused (server flags on the own row)', () => {
  it('under_18 reason, or the restricted flag with any reason', () => {
    expect(isAccountPaused({ role: 'renter', restrictedReason: 'under_18' })).toBe(true);
    expect(isAccountPaused({ role: 'renter', accountRestricted: true })).toBe(true);
    expect(isAccountPaused({ role: 'host', accountRestricted: true, restrictedReason: 'admin_action', birthday: '1990-01-01' })).toBe(true);
  });
  it('not paused: normal users, null/false flags, and staff', () => {
    expect(isAccountPaused({ role: 'renter' })).toBe(false);
    expect(isAccountPaused({ role: 'renter', accountRestricted: false })).toBe(false);
    expect(isAccountPaused({ role: 'renter', accountRestricted: null, restrictedReason: null })).toBe(false);
    expect(isAccountPaused({ role: 'admin', accountRestricted: true })).toBe(false);
    expect(isAccountPaused({ role: 'support', restrictedReason: 'under_18' })).toBe(false);
    expect(isAccountPaused(null)).toBe(false);
  });
});

describe('what a reload shows (the user object comes straight from get_my_user)', () => {
  it('under-18 account, no birthday on file: the Legal paused wording, no date field', () => {
    const html = render({ id: 'u1', role: 'renter', birthday: null, accountRestricted: true, restrictedReason: 'under_18' });
    expect(html).toContain(COPY.underAge.title);
    expect(html).toContain(COPY.underAge.body);
    expect(html).not.toContain('type="date"');
  });
  it('under-18 with only the reason set (flag missing) is still paused', () => {
    expect(render({ id: 'u1', role: 'renter', birthday: null, restrictedReason: 'under_18' })).toContain(COPY.underAge.title);
  });
  it('restricted for another reason, birthday on file: paused with the neutral wording, not the age wording', () => {
    const html = render({ id: 'u2', role: 'renter', birthday: '1990-01-01', accountRestricted: true, restrictedReason: 'admin_action' });
    expect(html).toContain(COPY.restricted.body);
    expect(html).not.toContain('18 and older');
    expect(html).not.toContain('type="date"');
  });
  it('a normal account with no birthday still gets the birthday form', () => {
    const html = render({ id: 'u3', role: 'renter', birthday: null });
    expect(html).toContain(COPY.confirm.title);
    expect(html).toContain('type="date"');
  });
});

describe('wiring', () => {
  it('AuthContext maps the flags from the caller own row (get_my_user), and the client never calls a restriction helper', () => {
    const auth = read('contexts/AuthContext.tsx');
    expect(auth).toContain('accountRestricted: supabaseUser.account_restricted === true');
    expect(auth).toContain('restrictedReason: supabaseUser.restricted_reason || undefined');
    expect(auth).toContain('fetchMyUserRow()');
    for (const f of ['contexts/AuthContext.tsx', 'navigation/RootNavigator.tsx', 'screens/auth/BirthdayGateScreen.tsx', 'utils/onboardingGate.ts', 'services/accountSetupService.ts']) {
      expect(strip(read(f))).not.toMatch(/is_restricted|is_staff/);
    }
  });
  it('RootNavigator pauses before any other gate', () => {
    const nav = read('navigation/RootNavigator.tsx');
    expect(nav).toContain('if (isAccountPaused(user) || needsBirthday(user)) return <BirthdayGateScreen />;');
    expect(nav.indexOf('isAccountPaused(user)')).toBeLessThan(nav.indexOf('const needsRenterIntent'));
  });
  it('a paused account with a birthday is not asked for one', () => {
    expect(needsBirthday({ role: 'renter', birthday: '1990-01-01', accountRestricted: true })).toBe(false); // handled by isAccountPaused in RootNavigator
  });
});

describe('which paused screen is selected, by account state (non-age copy approved by Legal)', () => {
  const NON_AGE = { title: 'Account paused for review', body: "Your Rhome account is paused and can't be used at this time.", link: 'Sign out' };
  const restrictedAdults = [
    { id: 'a1', role: 'renter', birthday: '1990-01-01', accountRestricted: true, restrictedReason: 'admin_action' },
    { id: 'a2', role: 'host', birthday: '1985-05-05', accountRestricted: true, restrictedReason: 'fraud' },
    { id: 'a3', role: 'renter', birthday: '1990-01-01', accountRestricted: true },
    { id: 'a4', role: 'renter', birthday: null, accountRestricted: true, restrictedReason: 'spam' },
  ];
  const underAge = [
    { id: 'm1', role: 'renter', birthday: null, accountRestricted: true, restrictedReason: 'under_18' },
    { id: 'm2', role: 'renter', birthday: null, restrictedReason: 'under_18' },
    { id: 'm3', role: 'host', birthday: null, accountRestricted: true, restrictedReason: 'under_18' },
  ];
  it('the non-age copy is exactly the Legal-approved wording, in the one constants file', () => {
    expect(COPY.restricted.title).toBe(NON_AGE.title);
    expect(COPY.restricted.body).toBe(NON_AGE.body);
    expect(COPY.signOut).toBe(NON_AGE.link);
    expect(Object.keys(COPY.restricted).sort()).toEqual(['body', 'title']);
  });
  it.each(restrictedAdults)('restricted adult %# sees the non-age screen and never under-18 text', (u) => {
    const html = render(u);
    expect(html).toContain(NON_AGE.title);
    expect(html).toContain(NON_AGE.body);
    expect(html).toContain('Sign out');
    expect(html).not.toContain(COPY.underAge.body);
    const text = html.replace(/<[^>]*>/g, ' ');
    expect(text).not.toMatch(/18|adult|\bage\b|birthday|contact|@/i);
    expect(html).not.toContain('type="date"');
  });
  it.each(underAge)('under-18 user %# sees the age screen and never the non-age text', (u) => {
    const html = render(u);
    expect(html).toContain(COPY.underAge.body);
    expect(html).not.toContain(NON_AGE.body);
    expect(html).not.toContain('type="date"');
  });
  it('the under-18 gate and the restricted-adult screen have distinct titles (cleanup batch 1225)', () => {
    expect(COPY.underAge.title).toBe('You must be 18 or older to use Rhome');
    expect(COPY.restricted.title).toBe('Account paused for review');
    expect(COPY.underAge.title).not.toBe(COPY.restricted.title);
  });
  it('the two screens are different, and [FOR COUNSEL] is only in a code comment, never in UI strings', () => {
    expect(COPY.restricted.body).not.toBe(COPY.underAge.body);
    expect(JSON.stringify(COPY)).not.toMatch(/FOR COUNSEL|DECISION/);
    const src = read('constants/birthdayGateCopy.ts');
    expect(src).toMatch(/\/\/ \[FOR COUNSEL\] Wording for an account the server paused/);
    expect(read('screens/auth/BirthdayGateScreen.tsx')).not.toMatch(/FOR COUNSEL/);
  });
  it('selection depends only on the server flags: under_18 reason wins, anything else paused is non-age', () => {
    expect(isAccountPaused({ role: 'renter', accountRestricted: true, restrictedReason: 'under_18' })).toBe(true);
    const screen = read('screens/auth/BirthdayGateScreen.tsx');
    expect(screen).toMatch(/const ageReason = !user \|\| isUnderAgeRestricted\(user\) \|\| !isAccountPaused\(user\);/);
  });
});
