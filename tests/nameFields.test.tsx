import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import fs from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';

vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1', role: 'renter', profileData: {} }, updateUser: () => {} }) }));
vi.mock('@react-navigation/native', () => ({
  createNavigationContainerRef: () => ({ current: null, isReady: () => false, navigate: () => {}, getCurrentRoute: () => undefined }),
  useNavigation: () => ({ navigate: () => {}, goBack: () => {}, getParent: () => null }),
  useRoute: () => ({ params: {} }),
  useFocusEffect: () => {},
  useIsFocused: () => true,
}));
vi.mock('../components/WebBrandLogo', () => ({ WebBrandLogo: () => null }));
vi.mock('../components/host/HostChrome', () => ({ useHostMobileShell: () => ({ active: false, openDrawer: () => {} }), HostTopBar: () => null }));
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
vi.mock('../components/RhomeLogo', () => ({ RhomeLogo: () => null }));
vi.mock('expo-image', () => ({ Image: () => null }));
vi.mock('../contexts/NotificationContext', () => ({ useNotificationContext: () => ({ unreadCount: 0 }) }));
vi.mock('@expo/vector-icons', () => import('./mocks/vectorIcons'));

import {
  validateSignup, nameFieldErrors, joinNameParts, namePartsFromStored, NAME_PART_MAX_CHARS,
} from '../utils/signupValidation';
import { nameFromMetadata } from '../lib/socialAuthConfig';
import { FirstProfileWizardView } from '../screens/web/firstProfile/FirstProfileWizardView';
import { EMPTY_DRAFT, WIZARD_STEPS, withNameParts, canContinue } from '../utils/firstProfileWizard';

const root = path.resolve(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');
const decode = (s: string) => s.replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&');
const NAME_IDX = WIZARD_STEPS.findIndex((s) => s.id === 'name');
const noop = () => {};

describe('separate first / last name: validation', () => {
  it('both required, trimmed', () => {
    expect(nameFieldErrors('', '')).toEqual({ firstName: 'Enter your first name', lastName: 'Enter your last name' });
    expect(nameFieldErrors('   ', 'Doe')).toEqual({ firstName: 'Enter your first name' });
    expect(nameFieldErrors('Jane', ' \t ')).toEqual({ lastName: 'Enter your last name' });
    expect(nameFieldErrors(' Jane ', ' Doe ')).toEqual({});
  });
  it('sensible max length per box', () => {
    expect(NAME_PART_MAX_CHARS).toBe(50);
    const long = 'a'.repeat(NAME_PART_MAX_CHARS + 1);
    expect(nameFieldErrors(long, 'Doe').firstName).toMatch(/50 characters or fewer/);
    expect(nameFieldErrors('Jane', long).lastName).toMatch(/50 characters or fewer/);
    expect(nameFieldErrors('a'.repeat(50), 'b'.repeat(50))).toEqual({});
  });
  it('validateSignup reports the name problems first', () => {
    const ok = { firstName: 'Jane', lastName: 'Doe', email: 'jane@rhomeapp.io', password: 'longenough', birthday: '1995-05-05' };
    expect(validateSignup(ok)).toBeNull();
    expect(validateSignup({ ...ok, lastName: '' })).toBe('Enter your last name');
  });
  it('full name is kept as "First Last"', () => {
    expect(joinNameParts('  Jane ', ' Q  Doe ')).toBe('Jane Q Doe');
    expect(joinNameParts('Jane', '')).toBe('Jane');
  });
  it('prefill: stored first/last win; older rows with only a full name are split', () => {
    expect(namePartsFromStored({ first: 'Jane', last: 'Doe', full: 'Someone Else' })).toEqual({ firstName: 'Jane', lastName: 'Doe' });
    expect(namePartsFromStored({ first: null, last: null, full: 'Grace Brewster Hopper' })).toEqual({ firstName: 'Grace', lastName: 'Brewster Hopper' });
    expect(namePartsFromStored({ full: 'Cher' })).toEqual({ firstName: 'Cher', lastName: '' });
    expect(namePartsFromStored(null)).toEqual({ firstName: '', lastName: '' });
  });
});

describe('Google / social sign-in names (unchanged auth config)', () => {
  it('splits given_name / family_name when Google sends them', () => {
    expect(nameFromMetadata({ given_name: 'Ada', family_name: 'Lovelace', full_name: 'Ada Lovelace' })).toEqual({ fullName: 'Ada Lovelace', firstName: 'Ada', lastName: 'Lovelace' });
  });
  it('falls back to splitting the full name when Google sends only a full name', () => {
    expect(nameFromMetadata({ name: 'Ada Lovelace' })).toEqual({ fullName: 'Ada Lovelace', firstName: 'Ada', lastName: 'Lovelace' });
  });
});

describe('web email sign-up screen', () => {
  const src = read('screens/web/WebSignUpScreen.tsx');
  it('has separate First name and Last name boxes and no single Full name box', () => {
    expect(src).toContain('accessibilityLabel="First name"');
    expect(src).toContain('accessibilityLabel="Last name"');
    expect(src).toContain('autoComplete="given-name"');
    expect(src).toContain('autoComplete="family-name"');
    expect(src).not.toContain('accessibilityLabel="Full name"');
  });
  it('shows inline errors under the name boxes', () => {
    expect(src).toContain('{nameErrors.firstName ? <Text style={s.err} accessibilityRole="alert">');
    expect(src).toContain('{nameErrors.lastName ? <Text style={s.err} accessibilityRole="alert">');
  });
  it('writes first, last and "First Last" through register()', () => {
    expect(src).toContain('undefined, first, last, birthday.trim())');
    expect(src).toContain('joinNameParts(first, last)');
  });
});

describe('first-profile wizard name step', () => {
  const view = (draft = EMPTY_DRAFT, touched?: { first: boolean; last: boolean }) => decode(renderToStaticMarkup(
    <FirstProfileWizardView index={NAME_IDX} draft={draft} onChange={noop} onNext={noop} onBack={noop} onSkip={noop} saving={false} error={null} milestone={null}
      photo={{ uploading: false, onPick: noop, onRemove: noop, googlePhoto: null, onUseGoogle: noop }}
      payoff={{ headline: '', detail: '', onExplore: noop, onBoost: noop, finishing: null, boostLabel: '' }} width={1200} nameTouched={touched} />,
  ));
  it('renders two boxes: First name and Last name', () => {
    const html = view();
    expect(html).toContain('data-testid="first-name-input"');
    expect(html).toContain('data-testid="last-name-input"');
    expect(html).not.toContain('data-testid="name-input"');
  });
  it('inline error appears only after the box was left empty', () => {
    expect(view()).not.toContain('first-name-error');
    const html = view(EMPTY_DRAFT, { first: true, last: false });
    expect(html).toContain('data-testid="first-name-error"');
    expect(html).not.toContain('data-testid="last-name-error"');
  });
  it('editing a box keeps fullName = "First Last"', () => {
    const d1 = withNameParts(EMPTY_DRAFT, { firstName: 'Jane' });
    const d2 = withNameParts(d1, { lastName: 'Doe' });
    expect(d2.fullName).toBe('Jane Doe');
    expect(canContinue('name', d2)).toBe(true);
  });
  it('saves first, last and full name to the existing users columns', () => {
    const src = read('screens/web/WebFirstProfileWizardScreen.tsx');
    const full = 'full_' + 'name';
    const last = 'last_' + 'name';
    expect(src).toContain(`{ first_name: first, ${last}: last, ${full}: joinNameParts(first, last) }`);
  });
});
