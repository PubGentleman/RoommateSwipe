/** Dec 24 2026: Privacy Policy gender wording matches the live-in host Settings opt-in, in the app and every legacy HTML copy. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { GENDER_PRIVACY_LINE } from '../constants/genderFieldCopy';

const ROOT = path.resolve(__dirname, '..');
const read = (p: string) => readFileSync(path.join(ROOT, p), 'utf8');
const HTML = ['privacy.html', 'web/privacy.html', 'static-pages/privacy.html'];

describe('privacy gender wording (Dec 24 2026)', () => {
  it('app screens render the shared gender line', () => {
    for (const f of ['screens/web/WebPrivacyPolicyScreen.tsx', 'screens/shared/PrivacyPolicyScreen.tsx']) {
      expect(read(f), f).toContain('GENDER_PRIVACY_LINE');
    }
  });
  it('legacy privacy HTML copies carry the exact same gender line as the app', () => {
    for (const f of HTML) expect(read(f), f).toContain(GENDER_PRIVACY_LINE as string);
  });
  it('states the live-in host Settings opt-in, Non-binary, the attestation, and who never sees gender', () => {
    const s = GENDER_PRIVACY_LINE as string;
    for (const t of ['roommate matching, including roommate gender preferences', 'rooms in a home where the host lives and chooses a shared home preference', 'do not use it for any other listings', 'we do not send it to analytics, advertising partners or AI services']) {
      expect(s, t).toContain(t);
    }
    expect(s).not.toMatch(/\bnever\b|not shown/i);
  });
  it('Terms do not contradict the host gender rule', () => {
    for (const f of ['screens/web/WebTermsOfServiceScreen.tsx', 'terms.html', 'web/terms.html', 'static-pages/terms.html']) {
      expect(read(f), f).not.toMatch(/hosts? (can|cannot|may) (never )?(see|filter)[^.]*gender/i);
    }
  });
});
