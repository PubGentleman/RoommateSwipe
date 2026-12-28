import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { isSignedOutPublicRoute } from '../navigation/signedOutRoutes';
import { pickHeroListing, heroCardWidth } from '../utils/heroH1';

const ROOT = process.cwd();
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const decode = (src: string) => src.replace(/\\"/g, '"').replace(/\\u([0-9a-fA-F]{4})/g, (_m, h) => String.fromCharCode(parseInt(h, 16)));

const HEADLINE = 'Find your NYC room or roommate — direct.';
const SUBHEAD = 'Browse rooms, whole apartments, and roommates with no broker fees. Free to start for hosts and renters.';

describe('Option H1 card-first marketplace hero (Dec 27 2026)', () => {
  const home = read('screens/web/marketing/WebHomeScreen.tsx');
  const markup = decode(read('components/web/homeRedesignMarkup.ts'));
  const heroStart = markup.indexOf('<section class="hero h1hero"');
  const heroEnd = markup.indexOf('<section class="section" id="features">');
  const hero = markup.slice(heroStart, heroEnd);
  const header = markup.slice(0, heroStart);
  const native = read('screens/welcome/WelcomeHeroScreen.tsx');

  it('locks the H1 copy, single coral CTA and List a room text link on web and native', () => {
    expect(heroStart).toBeGreaterThan(0);
    for (const copy of [HEADLINE, SUBHEAD, 'Start browsing', 'List a room →', 'Direct host messaging', 'No broker fees', 'Free to start']) {
      expect(hero, 'web ' + copy).toContain(copy);
      expect(native, 'native ' + copy).toContain(copy);
    }
    expect(markup).not.toContain('Now in New York City');
    expect(markup).not.toContain('without the noise');
    expect(hero).toContain('Have a room or apartment?');
    expect(hero).toContain('class="h1-cta" href="/discover"');
    expect((hero.match(/class="h1-cta"/g) || []).length).toBe(1);
  });

  it('uses the coral #FF5A4A logo asset and drops the duplicate Get started pill', () => {
    expect(home).toContain("require('../../../assets/web/rhome-logo-onlight.png')");
    expect(native).toContain("require('../../assets/web/rhome-logo-onlight.png')");
    for (const src of [home, markup, native]) {
      expect(src).not.toContain('rhome-logo-light-coralwhite');
      expect(src).not.toContain('rhome-logo-light.svg');
      expect(src).not.toContain('#E8402F');
    }
    expect(header).toContain('href="/login">Log in</a>');
    expect(header).not.toContain('Get started');
    expect(markup).toContain('#FF5A4A');
  });

  it('shows the A1 listing card and peeking R1 roommate card with no Sample listing photo stamps', () => {
    expect(hero).toContain('data-hero-listing');
    expect(hero).toContain('Williamsburg');
    expect(hero).toContain('data-hero-roommate');
    expect(hero).toContain('94% Pi Match');
    expect(hero).not.toContain('Sample listing<');
    expect(markup).not.toContain('<span class="sample">Sample listing</span>');
    expect(native).not.toContain('Sample listing');
    expect(native).toContain('94% Pi Match');
    // Sample caption exists but is hidden once live listings render.
    expect(hero).toContain('Sample NYC listings &amp; profiles');
    expect(markup).toContain('.rh-home .h1hero[data-inventory="live"] [data-sample-caption] { display: none; }');
    expect(home).toContain("hero.setAttribute('data-inventory', 'live')");
  });

  it('prefers a real Williamsburg listing and skips test listings', () => {
    const rows = [
      { id: 't', title: '[TEST] iOS Host room', photos: ['https://x/a.jpg'], rent: 1200, neighborhood: 'Williamsburg' },
      { id: 'b', title: 'Bushwick loft', photos: ['https://x/b.jpg'], rent: 1400, neighborhood: 'Bushwick' },
      { id: 'w', title: 'Sunny Private Room in Williamsburg Loft', photos: ['https://x/w.jpg'], rent: 1650, neighborhood: 'Williamsburg' },
    ];
    expect(pickHeroListing(rows)?.id).toBe('w');
    expect(pickHeroListing([rows[0]])?.id).toBeUndefined();
    expect(pickHeroListing([])).toBeNull();
  });

  it('has no white-on-coral text', () => {
    const css = markup;
    expect(css).toMatch(/\.rh-home \.h1-cta \{[^}]*background: #FF5A4A; color: #111111;/);
    expect(css).not.toMatch(/\.h1-cta \{[^}]*color: #(FFF|FFFFFF|fff|ffffff)\b/);
    expect(native).toMatch(/ctaText: \{[^}]*color: '#111111'/);
    expect(native).not.toMatch(/ctaText: \{[^}]*color: '#(FFF|FFFFFF)'/i);
  });

  it('wires neighborhood chips to Discover search', () => {
    for (const q of ['Williamsburg', 'Astoria', 'Crown%20Heights', 'East%20Village', 'Bed-Stuy']) {
      expect(hero, q).toContain('href="/discover?q=' + q + '"');
    }
  });

  it('opens signed-out /discover for browse-before-signup while keeping member routes gated', () => {
    expect(isSignedOutPublicRoute('WebDiscover')).toBe(true);
    expect(isSignedOutPublicRoute('WebListingDetail')).toBe(true);
    for (const n of ['WebExplore', 'WebRoommates', 'WebMessages', 'WebProfile', 'WebSettings']) expect(isSignedOutPublicRoute(n), n).toBe(false);
    const svc = read('services/listingService.ts');
    expect(svc).toContain("const cols = (await hasSignedInSession()) ? '*' : LISTING_ANON_COLUMNS;");
  });

  it('prompts sign-up with contextual copy on high-intent actions', () => {
    expect(read('screens/web/WebExploreScreen.tsx')).toContain('Create a free account to tell this host you are interested.');
    expect(read('screens/web/hooks/useSavedListings.ts')).toContain('Sign up to save rooms and unlock roommate swiping.');
    expect(read('screens/web/WebListingDetailScreen.tsx')).toContain('Create a free account to message this host directly.');
    expect(read('screens/web/WebRoommatesScreen.tsx')).toContain('roommates-guest-prompt');
  });

  it('registers the native WelcomeHeroScreen ahead of Login on iOS and Android only', () => {
    const nav = read('navigation/RootNavigator.tsx');
    const w = nav.indexOf('name="WelcomeHero"');
    const l = nav.indexOf('<Stack.Screen name="Login" component={LoginScreen} />');
    expect(w).toBeGreaterThan(0);
    expect(w).toBeLessThan(l);
    expect(nav).toContain("Platform.OS !== 'web' ? <Stack.Screen name=\"WelcomeHero\"");
    for (const token of ['useSafeAreaInsets', 'decelerationRate="fast"', 'snapToInterval={cardWidth + GAP}', 'snapToAlignment="start"', 'elevation: 3', "overflow: 'visible'", 'android_ripple', 'paddingBottom: Math.max(insets.bottom']) {
      expect(native, token).toContain(token);
    }
    expect(read('screens/auth/LoginScreen.tsx')).toContain("route?.params?.mode === 'signup'");
  });

  it('computes the peek card width per spec', () => {
    expect(heroCardWidth(390)).toBe(262);
    expect(heroCardWidth(375)).toBe(247);
    expect(heroCardWidth(320)).toBe(240);
    expect(heroCardWidth(430)).toBe(300);
  });
});
