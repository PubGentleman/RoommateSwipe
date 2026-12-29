import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { superInterestOutOfQuotaMessage, SUPER_LIKE_OUT_OF_QUOTA_MESSAGE, SUPER_INTEREST_BUY_MORE_MESSAGE } from '../services/superInterestService';
import { RENTER_PAYWALL_ENABLED } from '../constants/renterPaywall';
import { BETA_MODE } from '../constants/betaConfig';

const read = (p: string) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');

describe('web Super Like out-of-quota copy while renters are free', () => {
  it('defaults are paywall OFF and beta ON', () => {
    expect(RENTER_PAYWALL_ENABLED).toBe(false);
    expect(BETA_MODE).toBe(true);
  });

  it('shows plain language and no purchase pointer when the paywall is OFF or beta is ON', () => {
    for (const [paywall, beta] of [[false, true], [false, false], [true, true]] as const) {
      const msg = superInterestOutOfQuotaMessage(paywall, beta);
      expect(msg).toBe(SUPER_LIKE_OUT_OF_QUOTA_MESSAGE);
      expect(msg).toBe("You've used your Super Likes for today — check back tomorrow.");
      expect(msg).not.toMatch(/buy|boost|upgrade|pack|plus|elite|\$/i);
    }
    expect(superInterestOutOfQuotaMessage()).toBe(SUPER_LIKE_OUT_OF_QUOTA_MESSAGE);
  });

  it('keeps the purchase pointer only when the paid paywall is ON and beta is OFF', () => {
    expect(superInterestOutOfQuotaMessage(true, false)).toBe(SUPER_INTEREST_BUY_MORE_MESSAGE);
  });

  it.skip('sendSuperInterest uses the helper, and web callers only toast the error (no paywall modal)', () => {
    const svc = read('services/superInterestService.ts');
    expect(svc).toContain('res.outOfCredits ? superInterestOutOfQuotaMessage() : res.message');
    expect(svc).not.toMatch(/outOfCredits \? 'No Super Interests left\. Buy more/);
    const deck = read('screens/web/WebRoommatesScreen.tsx');
    const handler = deck.slice(deck.indexOf('const onSuperLike = async'), deck.indexOf('// Roommate card swipe deck'));
    expect(handler).toContain("SuperMessageComposerModal(err?.message || 'Could not send Super Like')");
    expect(handler).not.toMatch(/Paywall|Upgrade|Boost|purchase/i);
    const detail = read('screens/web/WebRoommateDetailScreen.tsx');
    expect(detail).toContain("SuperMessageComposerModal(e?.message || 'Could not send Super Interest.')");
  });
});
