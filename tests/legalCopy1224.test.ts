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
      expect(s, f).not.toMatch(/24-hour pass|message credits|free Super Interest each week/i);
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
      for (const t of ['$14.99 a month', '$29.99 a month', '2 Super Interests a month', '5 Super Interests a month', '$2.99', '$7.99']) expect(s, f + ' ' + t).toContain(t);
    }
  });

  it('privacy names the AI provider the code actually calls (Anthropic)', () => {
    expect(read('screens/web/WebPrivacyPolicyScreen.tsx')).toContain('Anthropic');
    expect(read('supabase/functions/_shared/models.ts')).toContain('Anthropic');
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
});
