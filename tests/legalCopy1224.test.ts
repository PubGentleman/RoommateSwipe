/** Legal copy review, Dec 24 2026: /privacy, /terms and the new /data-deletion page (SPA + static HTML for non-JS crawlers). */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { deletionPolicyParagraph } from '../constants/deletionCopy';

const ROOT = path.resolve(__dirname, '..');
const read = (p: string) => readFileSync(path.join(ROOT, p), 'utf8');
const LEGAL = ['screens/web/WebPrivacyPolicyScreen.tsx', 'screens/web/WebTermsOfServiceScreen.tsx', 'screens/web/WebDataDeletionScreen.tsx', 'screens/web/_legalDraft.tsx'];

describe('legal copy 1224', () => {
  it('no TBD, no old date, no outdated renter upgrades on the legal pages', () => {
    for (const f of [...LEGAL, 'public/data-deletion.html', 'privacy.html', 'terms.html', 'web/privacy.html', 'web/terms.html', 'static-pages/privacy.html', 'static-pages/terms.html']) {
      const s = read(f);
      expect(s, f).not.toMatch(/\bTBD\b/);
      expect(s, f).not.toContain('March 24, 2026');
      expect(s, f).not.toMatch(/24-hour pass|message credits|free Super Interest each week/i);
      expect(s, f).not.toMatch(/attorney[- ]approved|reviewed by an attorney/i);
    }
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
    expect(s).toContain("security deposit cannot be more than one month\'s rent");
  });

  it('privacy names the AI provider the code actually calls (Anthropic)', () => {
    expect(read('screens/web/WebPrivacyPolicyScreen.tsx')).toContain('Anthropic');
    expect(read('supabase/functions/_shared/models.ts')).toContain('Anthropic');
  });

  it('/data-deletion is wired, public when signed out, and uses the honest deletion wording', () => {
    expect(read('App.tsx')).toContain("WebDataDeletion: 'data-deletion'");
    expect(read('navigation/signedOutRoutes.ts')).toContain("'WebDataDeletion'");
    expect((read('navigation/RootNavigator.tsx').match(/name="WebDataDeletion"/g) || []).length).toBe(4);
    const s = read('screens/web/WebDataDeletionScreen.tsx');
    expect(s).toContain('deletionPolicyParagraph()');
    expect(s).toContain('support@rhomeapp.io');
    expect(s).not.toMatch(/permanently deleted/i);
    expect(deletionPolicyParagraph()).toContain('we keep your information for now');
  });

  it('static data-deletion.html exists in public/ with plain-HTML instructions and the same deletion wording', () => {
    expect(existsSync(path.join(ROOT, 'public/data-deletion.html'))).toBe(true);
    const s = read('public/data-deletion.html');
    for (const t of ['Delete account', 'support@rhomeapp.io', 'Facebook', 'we keep your information for now', 'sign in within 30 days']) {
      expect(s, t).toContain(t);
    }
    expect(s).not.toContain('<script');
  });
});
