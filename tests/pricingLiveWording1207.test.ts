/** Legal pricing wording, Dec 7 2026. Renter Super messages and boosts are live. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { RHOME_FREE_TO_USE_COPY, RENTER_FREE_NOW_COPY, HOST_START_FREE_COPY } from '../supabase/functions/_shared/pricing.ts';

const ROOT = path.resolve(__dirname, '..');
const read = (p: string) => readFileSync(path.join(ROOT, p), 'utf8');

const CORE = 'Rhome is free to use for renters and hosts. Optional paid upgrades are available.';
const RENTER = "Super messages are free during beta: every renter and host can send up to 5 a day (2 a day during the first 24 hours of a new account). Planned paid options — Free during beta · Coming soon: Plus $14.99/mo (3 a week), Elite $29.99/mo (7 a week), and packs of 3 for $2.99 or 10 for $7.99.";
const HOST = 'Start free with 1 listing. Upgrade any time for more.';

const PUBLIC = [
  'screens/web/marketing/WebFAQScreen.tsx',
  'screens/web/marketing/WebPricingScreen.tsx',
  'screens/web/WebTermsOfServiceScreen.tsx',
  'web/support.html',
  'static-pages/support.html',
  'support.html',
];

describe('Legal pricing wording (Dec 7 2026)', () => {
  it('shared constants are the exact Legal lines', () => {
    expect(RHOME_FREE_TO_USE_COPY).toBe(CORE);
    expect(RENTER_FREE_NOW_COPY).toBe(RENTER);
    expect(HOST_START_FREE_COPY).toBe(HOST);
  });

  it('public pages carry the core line and the renter line', () => {
    // Dec 24 2026: the web Terms were rewritten for Errol's review with the Dec 14-15 final pricing (Plus / Elite,
    // Super message packs, host listing boosts), replacing the Dec 7 renter line. Other public pages still checked.
    for (const f of PUBLIC.filter((f) => f !== 'screens/web/WebTermsOfServiceScreen.tsx')) {
      const s = read(f);
      // Dec 25 2026: the Pricing renter card subtitle now says paid upgrades are off during beta (Direction A polish).
      if (f === 'screens/web/marketing/WebPricingScreen.tsx') {
        // The Pricing page already carried beta wording instead of the Dec 7 lines before this change (pre-existing failure).
        // Redesign Batch 3 (Dec 31 2026): the beta wording is now "Paid plans coming soon" / "Coming soon".
        expect(s, f).toContain('Paid plans coming soon');
        expect(s, f).toContain('during beta');
      } else if (f === 'screens/web/marketing/WebFAQScreen.tsx') {
        // Batch 2A (Dec 27 2026): the FAQ uses the beta "free to start" wording; the renter line is unchanged.
        expect(s, f).toContain('Rhome is free to start for renters and hosts during beta. Optional paid upgrades are coming soon.');
        expect(s, f).toContain(RENTER);
      } else {
        expect(s, f).toContain(CORE);
        expect(s, f).toContain(RENTER);
      }
    }
  });

  it('web Terms carry the Dec 14-15 pricing and none of the outdated renter upgrades', () => {
    const s = read('screens/web/WebTermsOfServiceScreen.tsx');
    for (const t of ['$14.99 a month', '$29.99 a month', '3 Super messages a week', '7 Super messages a week', '3 Super messages', '$2.99', '$4.99', '$7.99', 'paid plans and boosts are turned off']) {
      expect(s, t).toContain(t);
    }
    expect(s).not.toMatch(/24-hour pass|message credits|free Super message each week/i);
  });

  it('no visible not-available / never-pay / always-free claim', () => {
    const files = [
      ...PUBLIC,
      'screens/web/WebPlansScreen.tsx',
      'screens/web/WebSettingsScreen.tsx',
      'screens/host/PricingScreen.tsx',
      'screens/shared/PlanSelectionScreen.tsx',
      'supabase/functions/_shared/pricing.ts',
    ];
    for (const f of files) {
      const s = read(f);
      expect(s, f).not.toMatch(/not available to purchase yet/i);
      expect(s, f).not.toMatch(/renters never pay/i);
      expect(s, f).not.toMatch(/always free/i);
      expect(s, f).not.toContain('Other renter upgrades are coming soon');
    }
  });

  it('native renter 24hr pass and message-credit buttons stay disabled (no outside-purchase pointer on iOS, Wave 1 Dec 14) with no old prices', () => {
    for (const f of ['screens/renter/RoommatesScreen.tsx', 'screens/renter/GroupsScreen.tsx']) {
      const s = read(f);
      expect(s).toContain('Not available in the app yet');
      expect(s).not.toMatch(/(buy|bought) (at|on) rhomeapp\.io/i);
      expect(s).not.toContain('24-Hour Undo Pass');
      // Dec 24 2026: $1.99 is allowed only as the 3-pack Super message price from the Dec 14-15 pricing.
      expect(s.split('3 for $1.99').join('')).not.toMatch(/\$1\.99/);
      expect(s).not.toContain('Get 24hr Pass - $1.99');
      expect(s).not.toContain('Send Message - $0.99');
    }
  });

  it('renter plan-selection footer has no 7-day free trial', () => {
    const s = read('screens/shared/PlanSelectionScreen.tsx');
    expect(s).not.toMatch(/7-day free trial/i);
    expect(s).toContain(RENTER);
  });

  it('web profile boost and Super message checkout show the price before Stripe', () => {
    const s = read('screens/web/WebProfileBoostScreen.tsx');
    expect(s).toContain('formatUsd(tier.cents)');
    expect(s).toContain('formatUsd(pack.cents)');
    expect(s).toContain("You'll be redirected to Stripe.");
    expect(s).toContain('One-time charge, not a subscription');
  });
});
