import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Errol 7:02 PM ET Nov 30: intro slides make no social-proof or review claims; illustrative numbers say "Example";
// placeholder listing art says "Sample". Static source check (the screen needs native modules to render).
const src = readFileSync(fileURLToPath(new URL('../screens/shared/OnboardingScreen.tsx', import.meta.url).href), 'utf8');

const web = readFileSync(fileURLToPath(new URL('../screens/web/WebOnboardingScreen.tsx', import.meta.url).href), 'utf8');

describe('web intro slides copy (same rules)', () => {
  it('no thousands/reviews claims; Example label on the match card', () => {
    expect(web).not.toMatch(/thousands/i);
    expect(web).not.toMatch(/review/i);
    expect(web).toContain('headline: "Example: 87% compatible?');
    expect(web).toContain('>Example</Text>');
  });
});

describe('intro slides copy', () => {
  it('drops "Join thousands of renters" and any mention of reviews', () => {
    expect(src).not.toMatch(/thousands/i);
    expect(src).not.toMatch(/review/i);
  });
  it('labels match percentages as Example', () => {
    expect(src).toContain("headline: 'Example: 87% compatible?");
    expect(src).toMatch(/<Text style=\{styles\.sampleTag\}>Example<\/Text>/);
  });
  it('labels the placeholder listing card as Sample', () => {
    expect(src).toContain('>Sample</Text>');
    expect(src).toContain('accessibilityLabel="Sample listing, not a real listing"');
  });
});
