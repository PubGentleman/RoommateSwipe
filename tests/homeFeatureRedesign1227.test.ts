import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

const ROOT = process.cwd();
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

describe('Feature-forward home page redesign (Designer & Marketer, Dec 27 2026)', () => {
  const home = read('screens/web/marketing/WebHomeScreen.tsx');
  // The markup module stores HTML/CSS as JSON string literals, so quotes are backslash-escaped.
  const markup = read('components/web/homeRedesignMarkup.ts').replace(/\\"/g, '"').replace(/\\u([0-9a-fA-F]{4})/g, (_m, h) => String.fromCharCode(parseInt(h, 16)));

  it('renders the locked hero, feature, steps, and final CTA copy', () => {
    for (const copy of [
      // Option H1 hero (Dec 27 2026) replaced the earlier hero headline and eyebrow.
      'Find your NYC room or roommate — direct.',
      'Built for how New Yorkers actually move.',
      'Rooms & whole apartments in one feed',
      'Swipe on compatible roommates',
      'Team up with Place with my group',
      'Meet Pi, your match assistant',
      'Message hosts directly — free to chat',
      'Price competitively with Host Smart Pricing',
      'Three steps to your next NYC place.',
      'Ready for a simpler NYC move?',
      'Free to start for hosts and renters.',
    ]) expect(markup, copy).toContain(copy);
  });

  it('uses the original PNG logo and real listing photos, with no gray example placeholders', () => {
    expect(home).toContain('assets/web/rhome-logo-onlight.png');
    expect(home).not.toContain('rhome-lockup-coral.svg');
    expect(markup).not.toContain('rhome-lockup-coral.svg');
    expect(markup).not.toContain('Example photo');
    for (const p of ['williamsburg-living', 'crown-heights-kitchen', 'astoria-bedroom', 'east-village-apt', 'bedstuy-bedroom', 'nyc-neighborhood-golden']) {
      expect(fs.existsSync(path.join(ROOT, 'assets/web/home/' + p + '.jpg')), p).toBe(true);
    }
  });

  it('keeps pricing off the home page and Fair Housing only in the footer', () => {
    expect(markup).not.toMatch(/\$14\.99|\$29\.99|Renter Plus|Renter Elite/);
    expect(markup).not.toMatch(/paywall/i);
    expect(home).not.toMatch(/paywall/i);
    const footerAt = markup.indexOf('<footer');
    expect(footerAt).toBeGreaterThan(0);
    const beforeFooter = markup.slice(0, footerAt);
    // Option H1 hero copy/trust line say "no broker fees"; Fair Housing still appears only in the footer.
    expect(beforeFooter).not.toMatch(/Fair Housing/i);
    expect(markup.slice(footerAt)).toContain('Always Rhome Inc.');
  });

  it('wires CTAs to real routes', () => {
    for (const href of ['/discover', '/login', '/pricing', '/about', '/privacy', '/terms', '/WebCreateListing', '#features', '#how']) {
      expect(markup, href).toContain('href="' + href + '"');
    }
    expect(home).toContain("'/discover': 'WebDiscover'");
    expect(home).toContain("'/WebCreateListing': 'WebCreateListing'");
    expect(home).toContain("'/signup': 'WebSignUp'");
    expect(home).toContain("'/login': 'Login'");
  });

  it('uses the D3 light palette and keeps mobile bento single-column', () => {
    for (const c of ['#F2F3F5', '#FF5A4A', '#111111', '#FFB000']) expect(markup).toContain(c);
    expect(markup.toLowerCase()).not.toMatch(/#6d28d9|#a78bfa|#7c3aed|#8b5cf6/);
    expect(markup).toContain('.rh-home .bento > .fc { grid-column: 1 / -1; }');
  });
});
