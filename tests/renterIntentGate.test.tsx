/**
 * Regression (live smoke test, Dec 2 2026): a fresh web renter with no apartment_search_type crashed right after sign-up with
 * "Something went wrong" (useRoute called outside a navigator). RootNavigator rendered the intent screen bare, and the web screen
 * used WebPage's sidebar (useRoute) and useNavigation. Present on prod build 18e7e2f0 too.
 */
import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import fs from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import WebWhatAreYouLookingForScreen from '../screens/web/WebWhatAreYouLookingForScreen';
import WhatAreYouLookingForScreen from '../screens/renter/WhatAreYouLookingForScreen';
import { intentUpdatesForWebPath } from '../utils/renterIntent';
import { needsProfileQuestionnaire } from '../utils/onboardingGate';

const renter = { id: 'u1', role: 'renter', onboardingStep: 'profile', birthday: '1995-01-01', profileData: {} } as any;
// Only useAuth is faked; no NavigationContainer / navigator is provided anywhere in this file, which is the point.
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1', role: 'renter', profileData: {} }, updateUser: () => {} }) }));

// RootNavigator renders this gate outside any screen, so, exactly like React Navigation, both hooks throw here.
// (The real package cannot be loaded by the node test runner; these are its two error messages.)
vi.mock('@react-navigation/native', () => ({
  createNavigationContainerRef: () => ({ current: null, isReady: () => false, navigate: () => {}, getCurrentRoute: () => undefined }),
  useRoute: () => { throw new Error("Couldn't find a route object. Is your component inside a screen in a navigator?"); },
  useNavigation: () => { throw new Error("Couldn't find a navigation object. Is your component inside NavigationContainer?"); },
}));

vi.mock('../components/WebBrandLogo', () => ({ WebBrandLogo: () => null }));
vi.mock('../components/host/HostChrome', () => ({ useHostMobileShell: () => ({ active: false, openDrawer: () => {} }), HostTopBar: () => null }));
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
vi.mock('../components/RhomeLogo', () => ({ RhomeLogo: () => null }));
vi.mock('expo-image', () => ({ Image: () => null }));
vi.mock('../contexts/NotificationContext', () => ({ useNotificationContext: () => ({ unreadCount: 0 }) }));
vi.mock('@expo/vector-icons', () => import('./mocks/vectorIcons'));

const read = (p: string) => fs.readFileSync(path.resolve(__dirname, '..', p), 'utf8');
const withAuth = (el: React.ReactElement) => renderToStaticMarkup(el);

describe('the renter intent gate renders with no navigator around it', () => {
  it('web screen (no NavigationContainer, no route)', () => {
    const html = withAuth(<WebWhatAreYouLookingForScreen onComplete={() => {}} />);
    expect(html).toContain('What are you looking for in NYC?');
  });
  it('the shared wrapper RootNavigator uses, on web', () => {
    const html = withAuth(<WhatAreYouLookingForScreen onComplete={() => {}} />);
    expect(html).toContain('What are you looking for in NYC?');
  });
  it('the web screen no longer reads navigation or the sidebar shell', () => {
    const src = read('screens/web/WebWhatAreYouLookingForScreen.tsx').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(src).not.toMatch(/useNavigation|useRoute|WebPage|@react-navigation/);
  });
  it('RootNavigator puts the gate inside a navigator and the questionnaire follows', () => {
    const src = read('navigation/RootNavigator.tsx');
    const gate = src.slice(src.indexOf('if (needsRenterIntent) {'), src.indexOf('if (shouldSkipProfile ||'));
    expect(gate).toContain('<Stack.Navigator');
    expect(gate).toContain('name="OnboardingIntent"');
    expect(needsProfileQuestionnaire(renter)).toBe(true);   // after the intent step, an incomplete renter lands in the questionnaire
  });
});

describe('web intent choices are saved with the same values the native screen writes', () => {
  it('maps every card', () => {
    expect(intentUpdatesForWebPath('roommates')).toEqual({ apartment_search_type: 'with_roommates', listing_type_preference: 'room' });
    expect(intentUpdatesForWebPath('entire_apartment')).toEqual({ apartment_search_type: 'entire_apartment', listing_type_preference: 'entire_apartment' });
    for (const id of ['have_group', 'with_partner', 'solo']) expect(intentUpdatesForWebPath(id).apartment_search_type).toBe(id);
    expect(intentUpdatesForWebPath('nope').apartment_search_type).toBe('with_roommates');
  });
});
