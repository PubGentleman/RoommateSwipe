import { describe, it, expect } from 'vitest';
import { readFileSync, mkdtempSync, writeFileSync, existsSync } from 'fs';
import { execFileSync } from 'child_process';
import { tmpdir } from 'os';
import { join } from 'path';
import { AA } from '../constants/a11yColors';
import { contrastRatio } from '../utils/contrast';
import { splitFullName, validateSignup, isAdult, ageOn, latestAdultBirthday } from '../utils/signupValidation';
import { metaForRoute, titleFromRouteName, ROUTE_META } from '../utils/webSeo';
import { SIGNED_OUT_PUBLIC_ROUTES, isSignedOutPublicRoute } from '../navigation/signedOutRoutes';
import { realUrl, isPlaceholder, SOCIAL_LINKS, CONTACT_EMAIL } from '../constants/siteConfig';

const root = join(__dirname, '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');

describe('titles and 404', () => {
  it('no page title is an internal screen name', () => {
    for (const [k, v] of Object.entries(ROUTE_META)) expect(v.title, k).not.toMatch(/\bWeb[A-Z]/);
    expect(metaForRoute('WebHome').title).not.toContain('WebHome');
    expect(metaForRoute('WebPricing').title).toBe('Pricing | Rhome');
    expect(titleFromRouteName('WebHostPricing')).toBe('Host Pricing');
    expect(metaForRoute('WebSomethingNew').title).toBe('Something New | Rhome');
  });
  it('unknown URLs map to a real NotFound screen on web', () => {
    const app = read('App.tsx');
    expect(app).toContain("NotFound: '*'");
    expect(app).toContain('applyWebMeta');
    const nav = read('navigation/RootNavigator.tsx');
    expect((nav.match(/name="NotFound"/g) || []).length).toBeGreaterThanOrEqual(2); // signed-in and signed-out stacks
  });
});

describe('signed-out layout', () => {
  it('only public pages render for signed-out visitors; member routes get the gate', () => {
    for (const n of ['WebExplore', 'WebRoommates', 'WebPlans', 'WebGroups', 'WebMessages', 'WebProfile', 'WebSettings'])
      expect(isSignedOutPublicRoute(n), n).toBe(false);
    for (const n of ['WebHome', 'WebPricing', 'WebSignUp', 'WebPrivacyPolicy', 'WebTermsOfService']) expect(isSignedOutPublicRoute(n)).toBe(true);
    // batch 1227 night: standalone /fair-housing (Legal Screens D3) and signed-out /discover (Option H1) are both intentional public routes, so the list is 20
    for (const n of ['WebFairHousing', 'WebDiscover']) expect(isSignedOutPublicRoute(n), n).toBe(true);
    // Batch 2A: the city area guide hub and area pages (/boroughs, /boroughs/<slug>) are public marketing pages, so the list is 22
    for (const n of ['WebCityAreas', 'WebCityArea']) expect(isSignedOutPublicRoute(n), n).toBe(true);
    // CTO-245: offer links (/offer/:code) are public before sign-in, so the list is 23
    expect(isSignedOutPublicRoute('WebOfferLink')).toBe(true);
    // CTO-246: /unsubscribe?t=token from announcement emails must work signed out, so the list is 24
    expect(isSignedOutPublicRoute('WebUnsubscribe')).toBe(true);
    expect(SIGNED_OUT_PUBLIC_ROUTES.length).toBeLessThan(25);
    const nav = read('navigation/RootNavigator.tsx');
    expect(nav).toMatch(/name="WebExplore" component=\{signedOutScreen\('WebExplore'/);
  });
});

describe('sign-up form', () => {
  const today = new Date(Date.UTC(2026, 11, 2));
  it('splits names', () => {
    expect(splitFullName('  Jane   Q  Doe ')).toEqual({ first: 'Jane', last: 'Q Doe', full: 'Jane Q Doe' });
    expect(splitFullName('Cher')).toEqual({ first: 'Cher', last: '', full: 'Cher' });
  });
  it('enforces 18+ on the exact birthday', () => {
    expect(isAdult('2008-12-02', today)).toBe(true);
    expect(isAdult('2008-12-03', today)).toBe(false);
    expect(ageOn('2000-02-29', new Date(Date.UTC(2026, 1, 28)))).toBe(25);
    expect(latestAdultBirthday(today)).toBe('2008-12-02');
  });
  it('rejects bad input with a short message', () => {
    const ok = { firstName: 'Jane', lastName: 'Doe', email: 'jane@rhomeapp.io', password: 'longenough', birthday: '1995-05-05' };
    expect(validateSignup(ok, today)).toBeNull();
    expect(validateSignup({ ...ok, firstName: ' ' }, today)).toMatch(/first name/i);
    expect(validateSignup({ ...ok, lastName: ' ' }, today)).toMatch(/last name/i);
    expect(validateSignup({ ...ok, email: 'nope' }, today)).toMatch(/email/i);
    expect(validateSignup({ ...ok, password: 'short' }, today)).toMatch(/8/);
    expect(validateSignup({ ...ok, birthday: '' }, today)).toMatch(/birth/i);
    expect(validateSignup({ ...ok, birthday: '2001-02-31' }, today)).toMatch(/real date/i);
    expect(validateSignup({ ...ok, birthday: '2015-01-01' }, today)).toMatch(/18/);
  });
  it('form is wired to register(), reflows on phones and has the fields', () => {
    const src = read('screens/web/WebSignUpScreen.tsx');
    expect(src).toContain('useWindowDimensions');
    expect(src).toContain('narrow ? null');
    expect(src).toContain('validateSignup');
    expect(src).toContain("'aria-label': 'Date of birth'");
    expect(src).toContain('register(email.trim(), password, joinNameParts(first, last), userRole as any, hostType as any, undefined, first, last, birthday.trim())');
    expect(src).not.toMatch(/split\('@'\)\[0\]/);
  });
  it('draft migration 07 exists with rollback and keeps 18+ server-side', () => {
    const sql = read('supabase/drafts/fixes/07_signup_name_birthday.sql');
    expect(sql).toMatch(/18 years/);
    expect(sql).toMatch(/create or replace function public\.handle_auth_user_created/i);
    expect(read('supabase/drafts/fixes/07_signup_name_birthday.rollback.sql')).toMatch(/handle_auth_user_created/);
  });
});

describe('accessibility', () => {
  it('pinch zoom is allowed', () => {
    const html = read('public/index.html');
    expect(html).not.toMatch(/user-scalable\s*=\s*no/);
    expect(html).not.toMatch(/maximum-scale/);
  });
  it('AA tokens reach 4.5:1 on the backgrounds they are used on', () => {
    for (const bg of ['#FFFFFF', '#EEF1F5', '#F2F4F7']) {
      expect(contrastRatio(AA.primaryText, bg), `primaryText on ${bg}`).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(AA.ink2, bg), `ink2 on ${bg}`).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(AA.ink3, bg), `ink3 on ${bg}`).toBeGreaterThanOrEqual(4.5);
    }
    expect(contrastRatio(AA.secondaryText, '#FFFFFF')).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(AA.secondaryText, '#EEF1F5')).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(AA.onBrand, '#FF5A4A')).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(AA.onBrand, '#4ECDC4')).toBeGreaterThanOrEqual(4.5);
  });
  it('brand colors are unchanged', () => {
    const shell = read('screens/web/marketing/_shell.tsx');
    expect(shell).toContain('primary: LIGHT.coral');
    // D3 (Batch 2A): the legacy teal secondary tokens are retired from the marketing shell.
    expect(shell).not.toContain('#4ECDC4');
  });
  it('marketing shell uses real links, landmarks and headings', () => {
    const shell = read('screens/web/marketing/_shell.tsx');
    expect(shell).toContain('role="navigation"');
    expect(shell).toContain('role="main"');
    expect(shell).toContain('role="contentinfo"');
    expect(shell).toMatch(/accessibilityRole="link"/);
    expect(shell).toMatch(/href/);
    expect(shell).toMatch(/role="heading" aria-level=\{1\}/);
  });
});

describe('contact, socials and noindex switch', () => {
  it('contact email comes from config; socials are real links or hidden; Twitter is X', () => {
    expect(CONTACT_EMAIL).toBe('hello@rhomeapp.io');
    expect(realUrl('[placeholder: X (Twitter) profile URL]')).toBeNull();
    expect(isPlaceholder('[x]')).toBe(true);
    expect(realUrl('https://x.com/rhome')).toBe('https://x.com/rhome');
    expect(SOCIAL_LINKS.map((l) => l.label)).toEqual(['X', 'Instagram', 'LinkedIn']);
    const shell = read('screens/web/marketing/_shell.tsx');
    expect(shell).not.toMatch(/>Twitter</);
    expect(shell).toContain('SOCIAL_LINKS');
    expect(read('screens/web/marketing/WebContactScreen.tsx')).toContain('CONTACT_EMAIL');
  });
  it('indexing is one config switch, default off', () => {
    const cfg = JSON.parse(read('config/site.json'));
    expect(cfg.allowIndexing).toBe(false);
    const run = (allow: boolean) => {
      const dir = mkdtempSync(join(tmpdir(), 'dist-'));
      writeFileSync(join(dir, '_headers'), '/*\n  X-Frame-Options: DENY\n  X-Robots-Tag: noindex, nofollow\n');
      writeFileSync(join(dir, 'index.html'), '<html><head><meta name="robots" content="noindex, nofollow" /><meta property="og:image" content="https://rhome-web-preview.pages.dev/og-image.png" /></head></html>');
      const cfgPath = join(root, 'config', 'site.json');
      const original = readFileSync(cfgPath, 'utf8');
      try {
        writeFileSync(cfgPath, JSON.stringify({ ...cfg, allowIndexing: allow, siteUrl: 'https://example.test' }));
        execFileSync('node', [join(root, 'scripts/apply-site-config.js'), dir]);
      } finally {
        writeFileSync(cfgPath, original);
      }
      return {
        headers: readFileSync(join(dir, '_headers'), 'utf8'),
        robots: readFileSync(join(dir, 'robots.txt'), 'utf8'),
        html: readFileSync(join(dir, 'index.html'), 'utf8'),
        sitemap: existsSync(join(dir, 'sitemap.xml')),
      };
    };
    const off = run(false);
    expect(off.headers).toMatch(/X-Robots-Tag: noindex/);
    expect(off.robots).toContain('Disallow: /');
    expect(off.html).toContain('noindex, nofollow');
    expect(off.sitemap).toBe(false);
    const on = run(true);
    expect(on.headers).not.toMatch(/X-Robots-Tag/);
    expect(on.robots).toContain('Allow: /');
    expect(on.html).toContain('index, follow');
    expect(on.html).toContain('https://example.test/og-image.png');
    expect(on.sitemap).toBe(true);
  });
  it('PWA manifest is linked and valid', () => {
    expect(read('public/index.html')).toContain('rel="manifest"');
    const m = JSON.parse(read('public/manifest.webmanifest'));
    expect(m.name).toBe('Rhome');
    expect(m.icons.length).toBeGreaterThan(1);
  });
});

describe('email confirmation resend', () => {
  const src = read('screens/web/WebVerificationPendingScreen.tsx');
  it('actually calls supabase.auth.resend with a cooldown, not just a toast', () => {
    expect(src).toMatch(/supabase\.auth\.resend\(\{\s*type: 'signup',\s*email: rawEmail,/);
    expect(src).toContain('setCooldown(60)');
    expect(src).not.toContain("notify('Verification email resent')");
  });
  it('the page stays reachable signed out', () => {
    expect(isSignedOutPublicRoute('WebVerificationPending')).toBe(true);
  });
});
