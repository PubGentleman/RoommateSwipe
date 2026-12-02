import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');
const marketing = fs.readdirSync(path.join(root, 'screens/web/marketing')).filter((f) => f.endsWith('.tsx')).map((f) => `screens/web/marketing/${f}`);
const publicFacing = ['screens/web/WebLoginScreen.tsx', 'screens/web/WebSignUpScreen.tsx', ...marketing];

describe('public pages carry no invented social proof', () => {
  it('login panel has no made-up person or quote', () => {
    const s = read('screens/web/WebLoginScreen.tsx');
    expect(s).not.toMatch(/Jessica|Martinez|Brooklyn, NY|changed my life/);
    expect(s).toMatch(/Verified renters/);
    expect(s).toMatch(/No placement fees and no per-match fees/);
  });
  it('no star glyphs, rating/user-count claims or press logos on login, sign-up or marketing pages', () => {
    for (const f of publicFacing) {
      const s = read(f);
      expect(s, f).not.toMatch(/★|⭐/);
      expect(s, f).not.toMatch(/\b\d[\d,.]*[kKmM+]\+? (renters|users|members|roommates|matches|happy|people|students|cities|listings|apartments|reviews)\b/);
      expect(s, f).not.toMatch(/\b\d\.\d ?(\/ ?5|stars?)\b/i);
      expect(s, f).not.toMatch(/as seen (in|on)|featured in|trusted by|forbes|techcrunch|new york times/i);
    }
  });
  it('the sample-data company invite screen is not routed', () => {
    const nav = read('navigation/RootNavigator.tsx');
    expect(nav).not.toMatch(/component=\{WebCompanyGroupInviteScreen\}/);
  });
});
