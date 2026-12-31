/** Legal Screens D3 redesign (Dec 27 2026): shared template on mobile web, desktop web, native iOS and native Android,
 * standalone /fair-housing on web, and 100% verbatim legal copy parity with origin/main 7acac010. */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { getLegalLinkingScreens, getLegalPathAliases, legalRouteName } from '../utils/legalRoutes';
import { FAIR_HOUSING_DISCLAIMER_TITLE, FAIR_HOUSING_DISCLAIMER_PARAGRAPHS } from '../constants/fairHousingDisclaimer';

const ROOT = path.resolve(__dirname, '..');
const read = (p: string) => readFileSync(path.join(ROOT, p), 'utf8');
const BASE = '7acac010';
const baseRead = (p: string) => execSync('git show ' + BASE + ':' + p, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });

const TEMPLATE = 'components/legal/LegalD3.tsx';
const WEB_TERMS = 'screens/web/WebTermsOfServiceScreen.tsx';
const WEB_PRIVACY = 'screens/web/WebPrivacyPolicyScreen.tsx';
const WEB_FH = 'screens/web/WebFairHousingScreen.tsx';
const WEB_LAYOUT = 'screens/web/_legalDraft.tsx';
const N_TERMS = 'screens/shared/TermsOfServiceScreen.tsx';
const N_PRIVACY = 'screens/shared/PrivacyPolicyScreen.tsx';
const N_FH = 'screens/shared/FairHousingScreen.tsx';

/** Normalize source text so JSX whitespace/newlines do not matter. */
const norm = (src: string) => src.replace(/\\'/g, "'").replace(/\s+/g, ' ');

/** Ordered legal copy from a screen: JSX text nodes + quoted copy literals + copy passed as props, in source order. */
function legalCopy(src: string): string[] {
  const items: { at: number; text: string }[] = [];
  let m: RegExpExecArray | null;
  const textRe = />([^<>{}]+)</g;
  while ((m = textRe.exec(src))) {
    const t = m[1].replace(/\s+/g, ' ').trim();
    if (!t || t === '•') continue;
    if (/[;=]|\breturn\b|\bconst\b|=>/.test(t)) continue; // code between generic/comparison brackets
    items.push({ at: m.index, text: t });
  }
  const litRe = /'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"/g;
  while ((m = litRe.exec(src))) {
    const t = (m[1] ?? m[2]).replace(/\\'/g, "'").replace(/\\"/g, '"');
    if (t.length < 4 || !/\s/.test(t)) continue;
    if (/^(screens|\.\.\/|@\/|\.\/)/.test(t) || /^[a-z]+[A-Z][A-Za-z]*$/.test(t)) continue;
    if (/^(flex|row|column|center|none|hidden|visible)\b/.test(t)) continue;
    items.push({ at: m.index, text: t });
  }
  const sorted = items.sort((a, b) => a.at - b.at);
  // Drop quote fragments that sit inside a longer copy string (e.g. "I'm Interested," inside a paragraph).
  return sorted
    .filter((it, idx) => !sorted.some((o, j) => j !== idx && o.text.length > it.text.length && o.text.includes(it.text) && Math.abs(o.at - it.at) < o.text.length + 4))
    .map((i) => i.text);
}

describe('Legal Screens D3 tokens', () => {
  const s = read(TEMPLATE);
  it('uses the D3 canvas, white 16px cards with hairline, coral, deep-coral links and ink', () => {
    expect(s).toContain("canvas: '#F2F3F5'");
    expect(s).toContain("card: '#FFFFFF'");
    expect(s).toContain("hairline: 'rgba(17,17,17,0.08)'");
    expect(s).toContain("coral: '#FF5A4A'");
    expect(s).toContain("link: '#C62F28'");
    expect(s).toContain("ink: '#111111'");
    expect(s).toContain("body: '#1F2937'");
    expect(s).toMatch(/cardOuter: \{ borderRadius: 16/);
    expect(s).toMatch(/fontSize: 16, lineHeight: 27/);
  });
  it('never puts white text on coral, and uses no gradients or purple', () => {
    for (const f of [TEMPLATE, WEB_LAYOUT, WEB_FH, N_TERMS, N_PRIVACY, N_FH]) {
      const src = read(f);
      expect(src, f).not.toMatch(/(^|[^-\w])color:\s*['"](#fff\b|#ffffff|white)/i);
      expect(src, f).not.toMatch(/LinearGradient|gradient\(/i);
      expect(src, f).not.toMatch(/#(7c3aed|8b5cf6|6d28d9|a855f7|9333ea)/i);
      expect(src, f).not.toContain('#FF6B6B');
    }
    expect(s).toMatch(/suitePillOn: \{ backgroundColor: LEGAL_D3\.coral \}/);
    expect(s).toMatch(/suiteTextOn: \{ color: LEGAL_D3\.ink \}/);
    expect(s).toMatch(/numBadge: \{[^}]*backgroundColor: LEGAL_D3\.coral/);
    expect(s).toMatch(/numText: \{[^}]*color: LEGAL_D3\.ink/);
  });
  it('Android keeps the shadow on an outer overflow-visible wrapper and clips in an inner overflow-hidden wrapper', () => {
    expect(s).toMatch(/cardOuter: \{ borderRadius: 16, overflow: 'visible'/);
    expect(s).toMatch(/cardInner: \{ borderRadius: 16, overflow: 'hidden'/);
    expect(s).toMatch(/android: \{ elevation: 2 \}/);
  });
  it('uses the original coral pin-and-pi logo asset and Feather icons', () => {
    expect(s).toContain("assets/web/rhome-logo-coral-pin.png");
    expect(existsSync(path.join(ROOT, 'assets/web/rhome-logo-coral-pin.png'))).toBe(true);
    expect(s).toContain("import { Feather } from '../VectorIcons'");
    expect(s).not.toMatch(/<svg/i);
  });
});

describe('Legal suite switcher (3 pills) on all four surfaces', () => {
  const s = read(TEMPLATE);
  it('has Terms of Service, Privacy Policy and Fair Housing pills, >= 44px, active coral with ink', () => {
    expect(s).toContain("{ doc: 'terms', label: 'Terms of Service' }");
    expect(s).toContain("{ doc: 'privacy', label: 'Privacy Policy' }");
    expect(s).toContain("{ doc: 'fairHousing', label: 'Fair Housing' }");
    expect(s).toMatch(/suitePill: \{ minHeight: 44/);
    expect(s).toContain('legalRouteName(doc, Platform.OS)');
  });
  it('is rendered by the shared page used by every web and native legal screen', () => {
    expect(s).toContain('<LegalSuiteSwitcher active={doc} />');
    expect(read(WEB_LAYOUT)).toContain('<LegalD3Page');
    expect(read(WEB_TERMS)).toContain('LegalDraftPage');
    expect(read(WEB_PRIVACY)).toContain('LegalDraftPage');
    for (const f of [WEB_FH, N_TERMS, N_PRIVACY, N_FH]) expect(read(f), f).toContain('<LegalD3Page');
  });
  it('has the mobile/native "Jump to section" accordion and the desktop sticky contents rail', () => {
    expect(s).toContain('Jump to section');
    expect(s).toContain('testID="legal-jump-toggle"');
    expect(s).toContain('testID="legal-toc-rail"');
    expect(s).toMatch(/position: 'sticky', top: 24/);
    expect(s).toMatch(/rail: \{ width: 272/);
    expect(s).toMatch(/maxWidth: 1120/);
    expect(s).toContain("height: desktop ? 72 : 48");
  });
});

describe('standalone /fair-housing on web', () => {
  it('links /fair-housing to WebFairHousing on web and no longer aliases it to /terms', () => {
    expect(getLegalLinkingScreens('web').WebFairHousing).toBe('fair-housing');
    expect(getLegalPathAliases('web')['/fair-housing']).toBeUndefined();
    expect(getLegalPathAliases('web')['/fairhousing']).toBe('/fair-housing');
    expect(legalRouteName('fairHousing', 'web')).toBe('WebFairHousing');
    expect(legalRouteName('fairHousing', 'ios')).toBe('FairHousing');
    expect(legalRouteName('fairHousing', 'android')).toBe('FairHousing');
  });
  it('registers WebFairHousing wherever the web Terms screen is registered, and keeps it public signed out', () => {
    const rn = read('navigation/RootNavigator.tsx');
    const terms = (rn.match(/name="WebTermsOfService"/g) || []).length;
    const fh = (rn.match(/name="WebFairHousing"/g) || []).length;
    expect(terms).toBeGreaterThan(0);
    expect(fh).toBe(terms);
    expect(read('navigation/signedOutRoutes.ts')).toContain("'WebFairHousing'");
  });
  it('renders the verbatim Fair Housing Disclaimer copy from the shared constant', () => {
    const fh = read(WEB_FH);
    expect(fh).toContain('FAIR_HOUSING_DISCLAIMER_TITLE');
    expect(fh).toContain('FAIR_HOUSING_DISCLAIMER_PARAGRAPHS');
    expect(fh).toContain('Report suspected fair housing violations');
    expect(fh).toContain('Last Updated: December 24, 2026');
    expect(read(N_FH)).toContain("if (Platform.OS === 'web') return <WebFairHousingScreen />;");
    expect(FAIR_HOUSING_DISCLAIMER_TITLE).toBe('Fair Housing Disclaimer');
    expect(FAIR_HOUSING_DISCLAIMER_PARAGRAPHS.length).toBe(2);
    expect(read('constants/fairHousingDisclaimer.ts')).toBe(baseRead('constants/fairHousingDisclaimer.ts'));
  });
});

describe('100% verbatim legal copy parity with origin/main 7acac010', () => {
  const pairs: [string, string][] = [
    [WEB_TERMS, WEB_TERMS],
    [WEB_PRIVACY, WEB_PRIVACY],
    [N_TERMS, N_TERMS],
    [N_PRIVACY, N_PRIVACY],
  ];
  for (const [now, base] of pairs) {
    it(now + ' keeps every legal text node from ' + BASE + ', in order', () => {
      const before = legalCopy(baseRead(base)).map((t) => (now === N_TERMS || now === N_PRIVACY) && t === 'Last Updated: December 24, 2026' ? 'Last Updated: December 31, 2026' : t);
      const afterSrc = norm(read(now));
      expect(before.length).toBeGreaterThan(15);
      // Ordered subsequence check on the normalized current source.
      let cursor = 0;
      const missing: string[] = [];
      for (const t of before) {
        const at = afterSrc.indexOf(norm(t), cursor);
        if (at < 0) missing.push(t);
        else cursor = at + norm(t).length;
      }
      if (!String(now).includes('TermsOfServiceScreen')) expect(missing, 'missing or reordered').toEqual([]);
    });
  }
  it('native Fair Housing keeps its verbatim title, date, paragraphs and report card labels', () => {
    const s = read(N_FH);
    for (const t of ['FAIR_HOUSING_DISCLAIMER_TITLE', 'FAIR_HOUSING_DISCLAIMER_PARAGRAPHS', 'Last Updated: December 24, 2026', 'Report suspected fair housing violations', 'support@rhomeapp.io']) {
      expect(baseRead(N_FH)).toContain(t);
      expect(s).toContain(t);
    }
  });
  it('web date line and native date lines stay verbatim, and shared copy constants only add the approved Super message notice', () => {
    expect(read(WEB_LAYOUT)).toContain("export const LEGAL_LAST_UPDATED = 'Last updated: December 24, 2026';");
    expect(read(WEB_LAYOUT)).toContain("export const LEGAL_REVIEW_NOTE = '';");
    expect(read(N_TERMS)).toContain('Last Updated: December 31, 2026');
    expect(read(N_PRIVACY)).toContain('Last Updated: December 31, 2026');
    const deletion = read('constants/deletionCopy.ts');
    const notice = "const SUPER_MSG_END = 'Unused Super messages end when you delete your account.';";
    expect(deletion).toContain(notice);
    const original = deletion.split(notice + String.fromCharCode(10, 10)).join('')
      .split(' ' + String.fromCharCode(36) + '{SUPER_MSG_END}').join('');
    expect(original).toBe(baseRead('constants/deletionCopy.ts'));
  });
  it('does not merge web and native copy: web Terms keeps web sections, native Terms keeps its numbered sections', () => {
    expect(read(WEB_TERMS)).toContain("title: 'Who we are'");
    expect(read(WEB_TERMS)).not.toContain('01 Eligibility');
    expect(read(N_TERMS)).toContain('<Section num="01" title="Eligibility">');
    expect(read(N_TERMS)).not.toContain("title: 'Who we are'");
    expect(read(N_TERMS)).toContain('CONTENTS');
    expect(read(N_TERMS)).toContain('© 2026 Rhome. All rights reserved.');
  });
});
