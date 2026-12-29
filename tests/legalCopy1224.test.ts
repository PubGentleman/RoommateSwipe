/** Legal copy review, Dec 24 2026: /privacy and /terms. Data deletion instructions live inside the Privacy Policy (Errol, Dec 24 2026: "Put it in the privacy policy"). */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { deletionPolicyParagraph } from '../constants/deletionCopy';

const ROOT = path.resolve(__dirname, '..');
const read = (p: string) => readFileSync(path.join(ROOT, p), 'utf8');
const PRIVACY = ['screens/web/WebPrivacyPolicyScreen.tsx', 'privacy.html', 'web/privacy.html', 'static-pages/privacy.html'];
const TERMS = ['screens/web/WebTermsOfServiceScreen.tsx', 'terms.html', 'web/terms.html', 'static-pages/terms.html'];
const LEGAL = [...PRIVACY, ...TERMS, 'screens/web/_legalDraft.tsx'];

describe('legal copy 1224', () => {
  it('no TBD, no old date, no outdated renter upgrades, no review note on the legal pages', () => {
    for (const f of LEGAL) {
      const s = read(f);
      expect(s, f).not.toMatch(/\bTBD\b/);
      expect(s, f).not.toContain('March 24, 2026');
      expect(s, f).not.toMatch(/24-hour pass|message credits|free Super message each week/i);
      expect(s, f).not.toMatch(/attorney[- ]approved|reviewed by an attorney/i);
      expect(s, f).not.toContain('Prepared for review');
      expect(s, f).not.toContain('pending attorney review');
    }
    expect(read('screens/web/_legalDraft.tsx')).toContain("export const LEGAL_REVIEW_NOTE = '';");
  });

  it('privacy and terms name Always Rhome Inc., the contact emails, 18+ and the NYC beta', () => {
    for (const f of ['screens/web/WebPrivacyPolicyScreen.tsx', 'screens/web/WebTermsOfServiceScreen.tsx']) {
      const s = read(f);
      expect(s, f).toContain('Always Rhome Inc.');
      expect(s, f).toContain('hello@rhomeapp.io');
      expect(s, f).toContain('support@rhomeapp.io');
      expect(s, f).toContain('18 or older');
      expect(s, f).toContain('New York City');
    }
  });

  it('terms say Rhome is a technology platform, not a broker, and state the NY deposit cap', () => {
    const s = read('screens/web/WebTermsOfServiceScreen.tsx');
    expect(s).toContain('Rhome is a technology platform');
    expect(s).toContain('Rhome is not a real estate broker');
    expect(s).toContain("security deposit cannot be more than one month's rent");
  });

  it('terms carry the Dec 14-15 pricing', () => {
    for (const f of TERMS) {
      const s = read(f);
      for (const t of ['$14.99 a month', '$29.99 a month', '3 Super messages a week', '7 Super messages a week', '$2.99', '$7.99']) expect(s, f + ' ' + t).toContain(t);
    }
  });

  it('privacy names xAI (Grok) with Zero Data Retention matching _shared/ai.ts, with no stale Anthropic/Claude claims', () => {
    const ai = read('supabase/functions/_shared/ai.ts');
    expect(ai).toContain("smart: 'grok-4.3'");
    expect(ai).toContain('store: false');
    for (const f of [...PRIVACY, 'screens/shared/PrivacyPolicyScreen.tsx']) {
      const s = read(f);
      expect(s, f).toContain('xAI (Grok');
      expect(s, f).toContain('Zero Data Retention');
      expect(s, f).toContain('store: false');
      expect(s, f).not.toMatch(/\b(Anthropic|Claude)\b/);
    }
    for (const f of [
      'screens/host/AgentGroupBuilderScreen.tsx',
      'screens/host/CompanyListingAIScreen.tsx',
      'screens/web/agent/WebAgentAIPairingScreen.tsx',
    ]) {
      expect(read(f), f).not.toMatch(/\b(Anthropic|Claude)\b/);
    }
  });

  it('the Privacy Policy (app + legacy copies) carries the full Data deletion instructions', () => {
    for (const f of PRIVACY) {
      const s = read(f);
      for (const t of [
        'Data deletion',
        'open Settings, and choose "Delete account."',
        'email support@rhomeapp.io',
        'Delete my account',
        'If you signed in with Facebook',
        'apps and websites connected to your Facebook account',
        'Download your data',
      ]) expect(s, f + ' :: ' + t).toContain(t);
    }
    // The app page renders the deletion wording from constants/deletionCopy; the static copies inline the same text.
    expect(read('screens/web/WebPrivacyPolicyScreen.tsx')).toContain('deletionPolicyParagraph()');
    for (const f of PRIVACY.filter((f) => f.endsWith('.html'))) {
      for (const t of ['we keep your information for now', 'sign in within 30 days', 'We have not yet set a date for permanent removal']) expect(read(f), f + ' :: ' + t).toContain(t);
    }
    for (const t of ['we keep your information for now', 'sign in within 30 days', 'We have not yet set a date for permanent removal']) expect(deletionPolicyParagraph(), t).toContain(t);
    expect(deletionPolicyParagraph()).toContain('we keep your information for now');
  });

  it('there is no separate /data-deletion page, route or link', () => {
    expect(existsSync(path.join(ROOT, 'public/data-deletion.html'))).toBe(false);
    expect(existsSync(path.join(ROOT, 'screens/web/WebDataDeletionScreen.tsx'))).toBe(false);
    expect(existsSync(path.join(ROOT, 'public/privacy.html'))).toBe(false);
    for (const f of [...LEGAL, 'App.tsx', 'navigation/RootNavigator.tsx', 'navigation/signedOutRoutes.ts', 'utils/webSeo.ts']) {
      const s = read(f);
      expect(s, f).not.toContain('WebDataDeletion');
      expect(s, f).not.toContain('data-deletion');
    }
  });

  it('legacy HTML copies match each other', () => {
    expect(read('privacy.html')).toBe(read('web/privacy.html'));
    expect(read('privacy.html')).toBe(read('static-pages/privacy.html'));
    expect(read('terms.html')).toBe(read('web/terms.html'));
    expect(read('terms.html')).toBe(read('static-pages/terms.html'));
  });
  it('web Terms and all three static Terms copies carry the standalone Fair Housing Disclaimer after Conduct and listings (Errol, Dec 24 2026 11:39 PM ET)', () => {
    for (const f of TERMS) {
      const s = read(f);
      expect(s, f).toContain('Fair Housing Disclaimer');
      for (const t of ['federal Fair Housing Act', 'New York State Human Rights Law', 'New York City Human Rights Law', 'lawful source of income (including housing vouchers and assistance programs)', 'never to brokers, agents, companies, or whole-unit rentals', 'report suspected violations to support@rhomeapp.io']) {
        expect(s, f + ' :: ' + t).toContain(t);
      }
      expect(s.split("title: 'Fair Housing Disclaimer'").length + s.split('<h2>Fair Housing Disclaimer</h2>').length - 2, f + ' once').toBe(1);
      const conduct = s.indexOf('Conduct and listings');
      const fh = s.indexOf('Fair Housing Disclaimer');
      const plans = s.indexOf('Plans and payments');
      expect(conduct, f).toBeGreaterThan(-1);
      expect(fh, f).toBeGreaterThan(conduct);
      expect(plans, f).toBeGreaterThan(fh);
      // existing conduct sentence and gender Terms lines stay intact
      expect(s, f).toContain('Hosts, agents and companies must post accurate, lawful listings and follow fair housing laws.');
    }
    expect(read('screens/web/WebTermsOfServiceScreen.tsx')).toContain('GENDER_TERMS_LINE');
    expect(read('screens/web/WebTermsOfServiceScreen.tsx')).toContain('GENDER_TERMS_HARASSMENT_LINE');
    for (const f of TERMS.filter((f) => f.endsWith('.html'))) {
      expect(read(f), f).toContain('Harassing or discriminating against someone because they are trans or Non-binary breaches these Terms.');
      expect(read(f), f).toContain('Gender preferences are allowed only for roommates and for rooms in a home the host lives in and shares.');
    }
  });
});
