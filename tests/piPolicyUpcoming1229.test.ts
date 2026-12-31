import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import {
  PI_POLICY_PRIVACY_BLOCKS,
  PI_POLICY_TERMS_LABEL,
  PI_POLICY_TERMS_BODY,
  PI_POLICY_EFFECTIVE_LABEL,
} from '../constants/piPolicyUpcoming';

// Legal source of truth. Skipped only if the shared Legal folder is not present on this machine.
const LEGAL = '/home/box/shared/roommateswipe/pi-profile-legal-copy/EDITED.md';
const root = path.resolve(__dirname, '..');
const read = (f: string) => fs.readFileSync(path.join(root, f), 'utf8');
const decode = (s: string) => s
  .replace(/<[^>]+>/g, '')
  .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
  .replace(/\s+/g, ' ').trim();

function legalSections() {
  const src = fs.readFileSync(LEGAL, 'utf8');
  const terms = src.split('## 2) Terms clause')[1].split('\n---')[0].trim();
  const priv = src.split('## 3) Privacy Policy section')[1].split('\n---')[0].trim();
  return { terms, priv };
}

function privacyLinesFromConstants(): string[] {
  const out: string[] = [];
  for (const b of PI_POLICY_PRIVACY_BLOCKS) {
    if (b.t === 'h') out.push('### ' + b.text);
    else if (b.t === 'sub') out.push('**' + b.text + '**');
    else if (b.t === 'ul') for (const it of b.items) out.push('- ' + it);
    else out.push(b.text);
  }
  return out;
}

const PRIVACY_HTML = ['web/privacy.html', 'privacy.html', 'static-pages/privacy.html'];
const TERMS_HTML = ['web/terms.html', 'terms.html', 'static-pages/terms.html'];

describe('Pi profiles upcoming policy text (Legal EDITED.md, effective Jan 13 2027)', () => {
  it('constants carry the settled backups line and the effective-date label', () => {
    const flat = privacyLinesFromConstants().join('\n');
    expect(flat).toContain("- Backups: We don't currently make backups that include Pi profiles. If we add them, they'll expire within 7 days, and we'll update this policy.");
    expect(flat).not.toContain('[N]');
    expect(PI_POLICY_EFFECTIVE_LABEL).toBe('Effective January 13, 2027');
  });

  it.skipIf(!fs.existsSync(LEGAL))('constants match EDITED.md sections 2 and 3 verbatim', () => {
    const { terms, priv } = legalSections();
    expect(privacyLinesFromConstants().join('\n')).toBe(priv.split('\n').filter((l) => l.trim()).join('\n'));
    expect('**' + PI_POLICY_TERMS_LABEL + '** ' + PI_POLICY_TERMS_BODY).toBe(terms.replace(/\s+/g, ' '));
  });

  it.skipIf(!fs.existsSync(LEGAL))('static privacy HTML pages contain section 3 verbatim as an upcoming update', () => {
    const { priv } = legalSections();
    const want = priv.split('\n').filter((l) => l.trim()).map((l) => l.replace(/^### /, '').replace(/^- /, '').replace(/^\*\*(.*)\*\*$/, '$1'));
    for (const f of PRIVACY_HTML) {
      const html = read(f);
      const m = html.match(/<section id="pi-profiles-upcoming"[\s\S]*?<\/section>/);
      expect(m, f).toBeTruthy();
      const sec = m![0];
      expect(sec, f).toContain('Upcoming update — Effective January 13, 2027');
      expect(sec, f).toContain('The Privacy Policy above stays in force until January 13, 2027.');
      const got = [...sec.matchAll(/<(h2|h3|p|li)[^>]*>([\s\S]*?)<\/\1>/g)].map((x) => decode(x[2]))
        .filter((t) => !t.startsWith('Upcoming update') && !t.startsWith('The Privacy Policy above'));
      expect(got, f).toEqual(want);
      // current policy stays: the upcoming block comes after the current content and before Contact
      expect(html.indexOf('Last updated: December 31, 2026'), f).toBeLessThan(html.indexOf('pi-profiles-upcoming'));
      expect(html.indexOf('pi-profiles-upcoming'), f).toBeLessThan(html.indexOf('<h2>Contact</h2>'));
    }
  });

  it.skipIf(!fs.existsSync(LEGAL))('static terms HTML pages contain section 2 verbatim as an upcoming update', () => {
    const { terms } = legalSections();
    const want = terms.replace(/\*\*/g, '').replace(/\s+/g, ' ');
    for (const f of TERMS_HTML) {
      const html = read(f);
      const m = html.match(/<section id="pi-terms-upcoming"[\s\S]*?<\/section>/);
      expect(m, f).toBeTruthy();
      const sec = m![0];
      expect(sec, f).toContain('Upcoming update — Effective January 13, 2027');
      expect(sec, f).toContain('The Terms of Service above stay in force until January 13, 2027.');
      const ps = [...sec.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/g)].map((x) => decode(x[1])).filter((t) => !t.startsWith('The Terms of Service above'));
      expect(ps, f).toEqual([want]);
      expect(html.indexOf('pi-terms-upcoming'), f).toBeLessThan(html.indexOf('<h2>Contact</h2>'));
    }
  });

  it('app screens (web and native) render the upcoming sections', () => {
    expect(read('screens/web/WebPrivacyPolicyScreen.tsx')).toContain('<PiUpcomingPrivacySection />');
    expect(read('screens/shared/PrivacyPolicyScreen.tsx')).toContain('<PiUpcomingPrivacySection />');
    expect(read('screens/web/WebTermsOfServiceScreen.tsx')).toContain('<PiUpcomingTermsSection />');
    expect(read('screens/shared/TermsOfServiceScreen.tsx')).toContain('<PiUpcomingTermsSection />');
  });
});
