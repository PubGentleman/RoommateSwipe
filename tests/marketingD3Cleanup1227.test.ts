import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { PLANS, RENTER_PAID_PLANS } from '../supabase/functions/_shared/pricing';
import { SUPER_INTEREST_PACKS } from '../supabase/functions/_shared/renterMonetization';

const ROOT = process.cwd();
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const MARKETING_DIR = path.join(ROOT, 'screens/web/marketing');
const marketingFiles = fs.readdirSync(MARKETING_DIR).filter((f) => /\.tsx?$/.test(f));

describe('Marketing pages: D3 Facebook Marketplace cleanup (Dec 27 2026)', () => {
  it('has zero Transit Grid leftovers in screens/web/marketing/', () => {
    expect(marketingFiles.length).toBeGreaterThanOrEqual(8);
    for (const f of marketingFiles) {
      const src = fs.readFileSync(path.join(MARKETING_DIR, f), 'utf8');
      expect(src, f + ' black border').not.toMatch(/border(Top|Bottom|Left|Right)?Color:\s*['"]#111111['"]/i);
      expect(src, f + ' newsprint fill').not.toMatch(/#F4F4F2/i);
      expect(src, f + ' JetBrains Mono').not.toMatch(/JetBrains Mono/i);
      expect(src, f + ' Archivo').not.toMatch(/Archivo/);
      expect(src, f + ' sharp radius').not.toMatch(/borderRadius:\s*[0-4]\b/);
      expect(src, f + ' left accent stripe').not.toMatch(/borderLeftWidth:\s*4\b/);
    }
  });

  it('How it works uses D3 floating cards, pills and sentence-case labels', () => {
    const how = read('screens/web/marketing/WebHowItWorksScreen.tsx');
    expect(how).toContain("'Plus Jakarta Sans'");
    expect(how).toContain('borderRadius: 16');
    expect(how).toContain('Step {st.n} of 4');
    for (const old of ['STEP 0', 'DISCOVER CARD', 'WHAT YOU SEE', 'WHAT YOU SET', 'ASK PI ABOUT THIS ROOM', 'WEEK 1']) {
      expect(how, old).not.toContain(old);
    }
    // Factual copy stays intact.
    // Batch 2A: the "Messaging hosts is free" claim is retired.
    expect(how).toContain('No per-message or per-match fees.');
    expect(how).not.toContain('Messaging hosts is free');
    expect(how).toContain('4 optional opt-ins · all off by default');
    expect(how).toContain('Pi chat learning is off by default and strictly opt-in.');
  });

  it('Pricing keeps renter plan numbers unchanged', () => {
    const pricing = read('screens/web/marketing/WebPricingScreen.tsx');
    // Batch 2A: the renter cards read their prices from the shared pricing source.
    // Redesign Batch 3 (Dec 31 2026): same $0 Renter Free card, new layout.
    expect(pricing).toContain('<B3H3>Renter {FREE_RENTER.label}</B3H3>');
    expect(pricing).toContain('<Price amount={FREE_RENTER.price} period="/ mo" />');
    expect(pricing).toContain('const FREE_RENTER = RENTER_PLAN_LIMITS.free;');
    expect(pricing).toContain('amount={usd(d.monthlyCents)}');
    expect(pricing).toContain('const plus = RENTER_PAID_PLANS.renter_plus;');
    expect(pricing).toContain('const elite = RENTER_PAID_PLANS.renter_elite;');
    expect(RENTER_PAID_PLANS.renter_plus.monthlyCents).toBe(1499);
    expect(RENTER_PAID_PLANS.renter_elite.monthlyCents).toBe(2999);
    // Batch 3 pricing shows no pack prices (nothing is for sale during beta).
    expect(pricing).toContain('RENTER_SUPER_MESSAGE_PLANS');
    expect(Object.values(SUPER_INTEREST_PACKS).map((p) => `${p.quantity}:${p.cents}`)).toEqual(['1:99', '3:199', '10:499']);
  });
});

describe('Fair Housing / broker disclaimer appears once on the website (Dec 27 2026)', () => {
  it('keeps the shared marketing footer notice', () => {
    const shell = read('screens/web/marketing/_shell.tsx');
    expect(shell).toContain('Fair Housing notice · ');
    expect(shell).toContain('Rhome is a technology platform, not a real estate broker.');
    expect(shell).not.toContain('Fair Housing · Tech platform, no broker fees.');
  });

  it('removes the repeated inline callouts', () => {
    expect(read('screens/web/marketing/WebHowItWorksScreen.tsx')).not.toMatch(/fairBox|Fair Housing notice/);
    expect(read('components/web/SidebarPanel.tsx')).not.toMatch(/Fair Housing|broker fees/);
    expect(read('screens/web/WebListingDetailScreen.tsx')).not.toContain('FAIR HOUSING NOTICE');
    expect(read('screens/web/WebExploreScreen.tsx')).not.toContain('Fair Housing laws apply.');
    expect(read('components/pi/PiDailyFeedView.tsx')).not.toMatch(/NYC 18\+ · Fair Housing|not a real estate broker\. No broker fees/);
  });

  it('leaves Consent Gate and listing-creation compliance in place', () => {
    expect(read('screens/web/WebCreateListingScreen.tsx')).toContain('testID="fair-housing-notice"');
  });
});

describe('Pricing page marks every paid plan as free during beta (Errol, Dec 27 2026 5:28 AM ET)', () => {
  it('uses the beta subtitle and Join free beta CTA, with no Billed monthly/annually', () => {
    const src = read('screens/web/marketing/WebPricingScreen.tsx');
    expect(src).not.toMatch(/Billed monthly|Billed annually/);
    // Redesign Batch 3: paid plans carry a "Coming soon" pill and an informational "Available at launch" button.
    expect(src).toContain('<B3Pill label="Free during beta · Coming soon" tone="tint" wrap testID="pricing-beta-plan-pill" />');
    expect(src).toContain("'Available at launch'");
    expect(src).toContain('label="Get started free"');
    expect(src).not.toContain('Join free beta');
    expect(src).not.toMatch(/checkout/i);
  });

  it('shows three renter cards sourced from RENTER_PAID_PLANS', () => {
    const src = read('screens/web/marketing/WebPricingScreen.tsx');
    expect(src).toContain('<B3Grid cols={3}>');
    expect(src).toContain('RENTER_PAID_PLANS.renter_plus');
    expect(src).toContain('RENTER_PAID_PLANS.renter_elite');
    expect(src).toContain('<B3H3>Renter {FREE_RENTER.label}</B3H3>');
  });
});

describe('Launch-friendly Agent and Company prices (Errol, Dec 27 2026 5:25 AM ET)', () => {
  it('sets Agent and Company monthly prices, annual = 10 x monthly', () => {
    expect(PLANS.agent_solo.monthlyCents).toBe(4900);
    expect(PLANS.agent_solo.annualCents).toBe(49000);
    expect(PLANS.agent_pro.monthlyCents).toBe(9900);
    expect(PLANS.agent_pro.annualCents).toBe(99000);
    expect(PLANS.agent_business.monthlyCents).toBe(17900);
    expect(PLANS.agent_business.annualCents).toBe(179000);
    expect(PLANS.company_starter.monthlyCents).toBe(12900);
    expect(PLANS.company_starter.annualCents).toBe(129000);
    expect(PLANS.company_pro.monthlyCents).toBe(24900);
    expect(PLANS.company_pro.annualCents).toBe(249000);
    expect(PLANS.company_enterprise.monthlyCents).toBeNull();
  });

  it('keeps Host and Renter prices unchanged and the Host -> Agent -> Company ladder clean', () => {
    expect(PLANS.host_free.monthlyCents).toBe(0);
    expect(PLANS.host_starter.monthlyCents).toBe(1999);
    expect(PLANS.host_pro.monthlyCents).toBe(3999);
    expect(PLANS.host_business.monthlyCents).toBe(7999);
    expect(PLANS.renter_free.monthlyCents).toBe(0);
    expect(PLANS.host_business.monthlyCents!).toBeLessThan(PLANS.company_starter.monthlyCents!);
    expect(PLANS.agent_business.monthlyCents!).toBeLessThan(PLANS.company_pro.monthlyCents!);
  });
});

describe('D3 cleanup beyond marketing, logo lockup, welcome gate, home pricing (Dec 27 2026)', () => {
  it('login and signup have no newsprint fills, black keylines or sharp role cards', () => {
    for (const f of ['screens/web/WebLoginScreen.tsx', 'screens/web/WebSignUpScreen.tsx']) {
      const src = read(f);
      expect(src, f).not.toMatch(/#F4F4F2/i);
      expect(src, f).not.toMatch(/border(Top|Bottom|Left|Right)?Color: '#111111'/);
      expect(src, f).not.toMatch(/borderRadius: 0\b/);
      expect(src, f).toContain('#F2F3F5');
    }
  });

  it('home page no longer shows the inline pricing block; pricing stays linked in nav and footer', () => {
    const home = read('screens/web/marketing/WebHomeScreen.tsx');
    expect(home).not.toContain('priceBand');
    expect(home).not.toContain('$14.99');
    const shell = read('screens/web/marketing/_shell.tsx');
    expect(shell).toContain("label: 'Pricing'");
    expect(shell).toContain('FooterLink label="Pricing"');
  });

  it('brand logos use the original Rhome PNG artwork with preserved props and home-link behavior', () => {
    expect(read('components/WebBrandLogo.tsx')).toContain('assets/web/rhome-logo-onlight.png');
    expect(read('components/WebBrandLogo.tsx')).toContain('assets/web/rhome-logo-ondark.png');
    expect(read('components/RhomeLogo.tsx')).toContain('assets/web/rhome-logo-onlight.png');
    expect(read('components/RhomeLogo.tsx')).toContain('assets/web/rhome-logo-ondark.png');
    for (const f of ['components/WebBrandLogo.tsx', 'components/RhomeLogo.tsx']) {
      const src = read(f);
      expect(src, f).not.toContain('RhomeBrandLockup');
      expect(src, f).toContain('BRAND_HOME_LABEL');
      expect(src, f).toContain('goBrandHome');
    }
    expect(read('components/RhomeLogo.tsx')).toContain("'icon-only'");
  });

  it('welcome gate stacks path cards on mobile and pins the light D3 theme', () => {
    const w = read('screens/web/WebWhatAreYouLookingForScreen.tsx');
    expect(w).toContain('const narrow = width < 768');
    expect(w).toContain('narrow ? s.pathCardNarrow : s.pathCardWide');
    expect(w).toContain("pathCardWide: { width: 'calc(50% - 8px)'");
    // Dec 27 2026 (CTO-159): the group card merged into Find a whole apartment + household question.
    for (const id of ['roommates', 'solo', 'entire_apartment']) expect(w).toContain(`id: '${id}'`);
    expect(w).not.toContain(`id: 'have_group'`);
    expect(w).toContain('intent-whole-followup');
    expect(w).not.toContain("id: 'with_partner'");
    expect(w).not.toContain("id: 'not_sure'");
    expect(w).not.toContain('linear-gradient');
    expect(w).toContain("borderColor: '#FF5A4A'");
    expect(w).toContain("pathCardNarrow: { width: '100%'");
    expect(w).toContain("getRhomeColors('light')");
    expect(w).toContain('tone="onLight"');
  });

  it('pricing hero shows the Coming soon pill', () => {
    expect(read('screens/web/marketing/WebPricingScreen.tsx')).toContain('<B3Pill label="Paid plans coming soon" tone="tint" testID="pricing-beta-pill" />');
  });
});
