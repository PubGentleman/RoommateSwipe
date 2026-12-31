import { describe, expect, it } from 'vitest';
import fs from 'node:fs';

const read = (p: string) => fs.readFileSync(p, 'utf8');

describe('Fair Housing links open the standalone Fair Housing page (CTO-242 fix 4)', () => {
  it('homepage footer path map sends /fair-housing to WebFairHousing', () => {
    const src = read('screens/web/marketing/WebHomeScreen.tsx');
    expect(src).toMatch(/'\/fair-housing':\s*'WebFairHousing'/);
    expect(src).not.toMatch(/'\/fair-housing':\s*'WebTermsOfService'/);
  });
  it.each([
    'screens/web/WebSettingsScreen.tsx',
    'screens/web/WebSignUpScreen.tsx',
    'screens/web/WebListingDetailScreen.tsx',
    'screens/auth/ConsentGateScreen.tsx',
  ])('%s does not send its Fair Housing link to Terms', (file) => {
    const src = read(file);
    expect(src).toMatch(/WebFairHousing/);
    expect(src).not.toMatch(/WebTermsOfService'[^\n]*section: 'fair-housing'/);
    expect(src).not.toMatch(/'WebTermsOfService' : 'FairHousing'/);
  });
});
