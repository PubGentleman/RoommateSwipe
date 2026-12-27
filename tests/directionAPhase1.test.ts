import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'fs';
import { join } from 'path';
import { contrastRatio } from '../utils/contrast';
import { rhomeTokens, getRhomeColors, getListingTypeTagLabel, getSubwayColor } from '../theme/rhomeTokens';
import { BIRTHDAY_GATE_COPY } from '../constants/birthdayGateCopy';
import { RENTER_WEB_NAV } from '../utils/roleAccess';
import { WHOLE_RENTER_WEB_NAV } from '../utils/wholeApartment';
import { TERMS_VERSION } from '../utils/legalConsent';

const root = join(__dirname, '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');

describe('Direction A Phase 1 — Tokens, Contrast, Assets & Fonts', () => {
  it('locks activeMode to light with dark scaffolded for Phase 2', () => {
    expect(rhomeTokens.activeMode).toBe('light');
    expect(getRhomeColors('light').bg).toBe('#F2F3F5');
    expect(getRhomeColors('light').coral).toBe('#FF5A4A');
    expect(getRhomeColors('light').onCoral).toBe('#111111');
    expect(getRhomeColors('light').coralText).toBe('#C62F28');
    expect(getRhomeColors('light').amber).toBe('#FFB000');
    expect(getRhomeColors('light').onAmber).toBe('#111111');
    expect(getRhomeColors('dark').bg).toBe('#111111');
    expect(rhomeTokens.layout.displayPoster).toBe(48);
  });

  it('enforces onCoral #111111 contrast >= 4.5:1 and never white on coral', () => {
    expect(contrastRatio('#111111', '#FF5A4A')).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio('#FFFFFF', '#FF5A4A')).toBeLessThan(4.5);
    expect(contrastRatio('#111111', '#FFB000')).toBeGreaterThanOrEqual(4.5);
    expect(rhomeTokens.contrastRules.neverWhiteOnCoral).toBe(true);
  });

  it('wires locked Concept 1 icons in app.json with #FF5A4A adaptive background (no #0F1020)', () => {
    const appJson = JSON.parse(read('app.json'));
    expect(appJson.expo.icon).toBe('./assets/icons/ios-app-icon-1024.png');
    expect(appJson.expo.android.adaptiveIcon.backgroundColor).toBe('#FF5A4A');
    expect(appJson.expo.android.adaptiveIcon.foregroundImage).toBe('./assets/icons/android-icon-foreground-1024.png');
    expect(appJson.expo.android.adaptiveIcon.backgroundImage).toBe('./assets/icons/android-icon-background-1024.png');
    expect(appJson.expo.android.adaptiveIcon.monochromeImage).toBe('./assets/icons/android-icon-monochrome-1024.png');
    expect(read('app.json')).not.toContain('#0F1020');
    for (const f of [
      'assets/icons/ios-app-icon-1024.png',
      'assets/icons/android-icon-foreground-1024.png',
      'assets/icons/android-icon-background-1024.png',
      'assets/icons/android-icon-monochrome-1024.png',
      'assets/icons/pi-badge-light.svg',
      'assets/icons/pi-badge-dark.svg',
    ]) {
      expect(existsSync(join(root, f)), f).toBe(true);
    }
  });

  it('self-hosts Plus Jakarta Sans and Inter woff2 files under public/fonts/', () => {
    for (const f of [
      'plus-jakarta-sans-500.woff2', 'plus-jakarta-sans-600.woff2', 'plus-jakarta-sans-700.woff2', 'plus-jakarta-sans-800.woff2',
      'inter-400.woff2', 'inter-500.woff2', 'inter-600.woff2',
    ]) {
      expect(existsSync(join(root, 'public/fonts', f)), f).toBe(true);
    }
    const css = read('public/tokens.css');
    expect(css).toContain('/fonts/plus-jakarta-sans-800.woff2');
    expect(css).toContain('/fonts/inter-400.woff2');
    expect(css).not.toContain('node_modules');
  });

  it('keeps noindex, nofollow and robots.txt intact and TERMS_VERSION unchanged', () => {
    expect(TERMS_VERSION).toBe('2026-12-24');
    expect(read('public/index.html')).toContain('noindex, nofollow');
    expect(read('public/robots.txt')).toContain('Disallow: /');
  });
});

describe('Direction A Phase 1 — Follow-ups & Compliance', () => {
  it('sets restricted-adult paused title to Account paused (Legal via Elon)', () => {
    expect(BIRTHDAY_GATE_COPY.restricted.title).toBe('Account paused');
    expect(BIRTHDAY_GATE_COPY.underAge.title).toBe('You must be 18 or older to use Rhome');
  });

  it('removes leftover unsourced tips from WebCreateListingScreen', () => {
    const src = read('screens/web/WebCreateListingScreen.tsx');
    expect(src).not.toContain('within 5% of comparable units get inquiries 3 days faster');
    expect(src).not.toContain('available within 30 days get prioritized in search results');
  });

  it('removes forced darkBackground prop from the three renter screens', () => {
    for (const f of [
      'screens/renter/WhatAreYouLookingForScreen.tsx',
      'screens/renter/GroupInviteAcceptScreen.tsx',
      'screens/renter/GroupSetupScreen.tsx',
    ]) {
      expect(read(f), f).not.toContain('darkBackground');
    }
  });
});

describe('Direction A Phase 1 — Discover Hub, Route Aliases & Card Helpers', () => {
  it('unifies Explore + Roommates into Discover while preserving /explore and /roommates aliases', () => {
    // CTO-168: Rooms and Roommates are separate nav entries (Rooms = WebExplore alias of the Discover hub).
    expect(RENTER_WEB_NAV.some((i) => i.key === 'WebExplore' && i.label === 'Places')).toBe(true);
    expect(WHOLE_RENTER_WEB_NAV.some((i) => i.key === 'WebExplore' && i.label === 'Places')).toBe(true);
    const app = read('App.tsx');
    expect(app).toContain("WebDiscover: 'discover'");
    expect(app).toContain("WebExplore: 'explore'");
    expect(app).toContain("WebRoommates: 'roommates'");
    const rn = read('navigation/RootNavigator.tsx');
    expect(rn).toContain('WebExploreAliasScreen');
    expect(rn).toContain('WebRoommatesAliasScreen');
  });

  it('normalizes listing-type tags and MTA subway colors', () => {
    expect(getListingTypeTagLabel('entire')).toBe('Whole unit');
    expect(getListingTypeTagLabel('shared_room')).toBe('Shared room');
    expect(getListingTypeTagLabel('private_room')).toBe('Room in shared apt');
    expect(getSubwayColor('L').bg).toBe('#A7A9AC');
    expect(getSubwayColor('4').bg).toBe('#00933C');
    expect(getSubwayColor('A').bg).toBe('#0039A6');
  });

  it('retires violet Pi styling from core tokens, StateTermsModal, PiBadge, and Discover cards', () => {
    for (const f of [
      'constants/tokens.ts',
      'components/ui/PiBadge.tsx',
      'components/ui/DirectionACard.tsx',
      'components/StateTermsModal.tsx',
      'screens/web/WebDiscoverScreen.tsx',
      'screens/web/WebExploreScreen.tsx',
      'screens/web/WebRoommatesScreen.tsx',
      'screens/web/marketing/_shell.tsx',
      'screens/web/marketing/WebHomeScreen.tsx',
      'screens/web/WebLoginScreen.tsx',
      'screens/web/WebSignUpScreen.tsx',
    ]) {
      const s = read(f);
      expect(s.toLowerCase(), f).not.toContain('#6d28d9');
      expect(s.toLowerCase(), f).not.toContain('#a78bfa');
    }
  });

  it('keeps WebSidebarLayout free of fixed 240px left margin below 768px', () => {
    const ws = read('components/WebSidebar.tsx');
    expect(ws).toContain('SIDEBAR_NARROW_BREAKPOINT');
    expect(ws).toContain('marginLeft: isNarrow ? 0 : SIDEBAR_WIDTH');
  });
});
