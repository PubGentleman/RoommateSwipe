import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { CONSENT_COPY } from '../utils/legalConsent';

const read = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8');
const src = read('screens/auth/ConsentGateScreen.tsx');
const palette = read('components/d3/batch2Palette.ts');

describe('Consent gate D3 redesign (updated to Batch 2 Allow / Dont allow spec, Dec 31 2026)', () => {
  it('keeps verbatim Terms copy, legal links, and Log out', () => {
    expect(CONSENT_COPY.title).toBe('Before you start');
    expect(CONSENT_COPY.termsLabel).toBe('I agree to the Terms of Service and Privacy Policy.');
    for (const s of ['{COPY.title}', '{COPY.body}', '{COPY.termsLabel}', '{COPY.continue}', 'COPY.mustAgree', 'COPY.failed', 'Read the Terms', 'Read the Privacy Policy', 'Fair Housing Notice', '>Log out<', '<RhomeLogo size="lg"']) {
      expect(src).toContain(s);
    }
  });

  it('uses neutral Allow / Dont allow radio cards and 2-param acceptTerms only', () => {
    expect(src).toContain('disabled={saving || !agree}');
    expect(src).toContain("await acceptTerms(TERMS_VERSION, xaiChoice === 'allow')");
    expect(src).toContain('consent-xai-allow');
    expect(src).toContain('consent-xai-dont');
    expect(src).toContain("Choose Allow or Don&apos;t allow to continue.");
  });

  it('uses D3 canvas #F2F3F5, white 540px card, 16px radius, #C62F28 links, and #FF5A4A + #111111 CTA', () => {
    expect(palette).toContain("canvas: '#F2F3F5'");
    expect(palette).toContain("link: '#C62F28'");
    expect(palette).toContain("coral: '#FF5A4A'");
    expect(palette).toContain("ink: '#111111'");
    expect(src).toContain('maxWidth: 540');
    expect(src).toContain('borderRadius: 16');
    expect(src).toContain('elevation: 4');
  });
});
