import { describe, it, expect } from 'vitest';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Batch 2 (Dec 31 2026): legacy intro slide screens (OnboardingScreen and WebOnboardingScreen)
// had zero navigation callers and were removed per Designer's Batch 2 spec (Screen 11 — O09).
describe('legacy intro slides removed in Batch 2', () => {
  it('removes OnboardingScreen.tsx and WebOnboardingScreen.tsx', () => {
    expect(existsSync(fileURLToPath(new URL('../screens/shared/OnboardingScreen.tsx', import.meta.url).href))).toBe(false);
    expect(existsSync(fileURLToPath(new URL('../screens/web/WebOnboardingScreen.tsx', import.meta.url).href))).toBe(false);
  });
});
