/** Boost vs Super (CTO-274): copy rules, Legal final strings, and "boosts never change match scores". */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  BOOST_EXPLAINER_PROFILE, BOOST_EXPLAINER_LISTING, SUPER_EXPLAINER, PAID_BOOST_PACKS_NOTE,
  BOOST_SUPER_BANNED_COPY, boostRemainingLabel, boostedPillFromMs,
} from '../constants/boostVsSuperCopy';
import { placeBoostedFairly } from '../utils/boostRotation';
import { rankDeck } from '../supabase/functions/_shared/matching/deck';
import { BOOST_SUPER_PLAN_COPY } from '../constants/boostVsSuperCopy';
import { SUPER_MESSAGE_DAILY_LIMIT } from '../supabase/functions/_shared/superMessageCatalog';
import { PLANS } from '../supabase/functions/_shared/pricing';

const root = path.resolve(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');

describe('Legal final Boost / Super copy', () => {
  it('uses Legal\'s final explainers exactly', () => {
    expect(BOOST_EXPLAINER_PROFILE).toBe('Boost shows your profile higher in search and decks for a set time, with a "Boosted" label. It doesn\'t message anyone or change your match score.');
    expect(BOOST_EXPLAINER_LISTING).toBe(BOOST_EXPLAINER_PROFILE.replace('your profile', 'your listing'));
    expect(SUPER_EXPLAINER).toBe("A Super is a standout like with an optional note, sent to one person. It uses 1 Super, and they don't have to reply.");
    expect(PAID_BOOST_PACKS_NOTE).toBe('Coming soon. Not available to buy yet.');
  });

  it('formats the Boost pill remaining time per spec', () => {
    expect(boostedPillFromMs(18 * 3600e3)).toBe('Boosted · 18h left');
    expect(boostRemainingLabel(42 * 60e3)).toBe('42m left');
    expect(boostRemainingLabel(50 * 3600e3)).toBe('2d left');
    expect(boostedPillFromMs(0)).toBeNull();
  });

  it('includes the banned phrases', () => {
    for (const p of ['super like', 'super boost', 'boost message', 'guaranteed matches', 'more matches']) {
      expect(BOOST_SUPER_BANNED_COPY).toContain(p);
    }
  });
});

describe('banned Boost / Super copy is absent from user-facing source', () => {
  const dirs = ['screens', 'components', 'constants', 'services', 'contexts', 'utils', 'navigation', 'supabase/functions'];
  const files: string[] = [];
  const walk = (d: string) => {
    for (const e of fs.readdirSync(path.join(root, d), { withFileTypes: true })) {
      const rel = path.join(d, e.name);
      if (e.isDirectory()) walk(rel);
      else if (/\.(tsx?|jsx?)$/.test(e.name)) files.push(rel);
    }
  };
  dirs.forEach(walk);

  it('has no banned phrase in string literals or JSX text (comments ignored)', () => {
    const hits: string[] = [];
    for (const f of files) {
      if (f === 'constants/boostVsSuperCopy.ts') continue;
      // stripeEvents 'fail(...)' strings are webhook processing results for logs, not user-facing copy.
      if (f === 'supabase/functions/_shared/stripeEvents.ts') continue;
      const src = read(f).replace(/^.*console\.(log|warn|error|info)\(.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
      for (const phrase of BOOST_SUPER_BANNED_COPY) {
        const re = new RegExp(phrase.replace(' ', '[ -]'), 'i');
        // Only look at quoted strings and JSX text, not identifiers like superLike.
        const strings = src.match(/(['"`])(?:\\.|(?!\1)[^\\])*\1|>[^<>{}]+</g) || [];
        for (const s of strings) if (re.test(s)) hits.push(`${f}: ${s.slice(0, 120)}`);
      }
    }
    expect(hits).toEqual([]);
  });

  it('native Super button no longer says "Super Like" and is not yellow', () => {
    const s = read('screens/renter/RoommatesScreen.tsx');
    expect(s).not.toContain('accessibilityLabel="Super Like"');
    expect(s).not.toContain('>Super Like<');
    expect(s).not.toContain('#FFC53D');
  });

  it('shared Boost kit has no lightning bolt', () => {
    const s = read('components/boost/BoostKit.tsx');
    expect(s).not.toMatch(/export function Bolt/);
    expect(s).toContain('TrendUp');
  });

  it('Settings has separate Boosts and Super messages rows', () => {
    const s = read('screens/web/WebSettingsScreen.tsx');
    expect(s).not.toContain('Boosts & Super messages');
    expect(s).toContain('settings-boosts-row');
    expect(s).toContain('settings-super-messages-row');
  });

  it('Boost screen no longer embeds Super messages, day pass or message credits', () => {
    const s = read('screens/web/WebProfileBoostScreen.tsx');
    expect(s).not.toMatch(/Super messages/);
    expect(s).not.toContain('day-pass-card');
    expect(s).not.toContain('message-credits-card');
  });
});

describe('an active boost never changes the match score', () => {
  it('placeBoostedFairly only reorders and keeps every item (and its score) identical', () => {
    const deck = Array.from({ length: 12 }, (_, i) => ({ id: 'u' + i, compatibility: 90 - i * 3, boosted: i === 7 || i === 10 }));
    const before = new Map(deck.map((d) => [d.id, d.compatibility]));
    const out = placeBoostedFairly(deck, (d) => d.boosted, 'viewer');
    expect(out.length).toBe(deck.length);
    expect(new Set(out.map((d) => d.id))).toEqual(new Set(deck.map((d) => d.id)));
    for (const d of out) expect(d.compatibility).toBe(before.get(d.id));
    // Same objects, so no score field can have been rewritten.
    for (const d of out) expect(deck).toContain(d);
  });

  it('the matching engine score does not read profile or listing boost state', () => {
    for (const f of ['supabase/functions/_shared/matching/deck.ts', 'supabase/functions/_shared/matching/scoring.ts', 'supabase/functions/_shared/matching/ranker.ts']) {
      const src = read(f).replace(/^.*console\.(log|warn|error|info)\(.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
      expect(src, f).not.toMatch(/profileBoost|profile_boost|listingBoost|listing_boost|isBoosted|is_boosted|boostExpires|boost_expires/);
    }
    expect(typeof rankDeck).toBe('function');
  });
});

describe('pricing cards', () => {
  it('describes free Super messages during beta using the daily limit', () => {
    expect(BOOST_SUPER_PLAN_COPY.superBeta).toBe('Super messages free during beta (' + SUPER_MESSAGE_DAILY_LIMIT + '/day)');
    const s = read('screens/web/marketing/WebPricingScreen.tsx');
    expect(s).not.toMatch(/free Super messages\/day/);
    expect(s).toContain('<BoostSuperExplainers');
    expect(s).toContain('<BoostSuperPlanLines');
  });

  it('Host Starter shows the 5 active listings defined by the plan', () => {
    expect(PLANS.host_starter.listings).toBe(5);
    expect(PLANS.host_starter.claimsPerMonth).toBe(5);
    expect(PLANS.host_starter.monthlyCents).toBe(1999);
    expect(PLANS.host_starter.freeBoostsPerMonth).toBe(1);
    const hosts = [PLANS.host_free, PLANS.host_starter, PLANS.host_pro, PLANS.host_business];
    expect(hosts.map((h) => h.claimsPerMonth)).toEqual([1, 5, 15, 40]);
    expect(hosts.map((h) => h.activeGroups)).toEqual([1, 3, 5, 10]);
    expect(read('screens/web/marketing/WebPricingScreen.tsx')).not.toMatch(/Up to 3 listings/);
  });
});
