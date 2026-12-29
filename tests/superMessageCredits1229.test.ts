import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  SUPER_MESSAGE_COPY,
  SUPER_MESSAGE_PACKS,
  RENTER_SUPER_MESSAGE_PLANS,
  HOST_SUPER_MESSAGE_PLANS,
  validateSuperMessageNote,
  nameWithPeriod,
  cancelLocationForPlatform,
} from '../constants/superMessageCopy';
import { DELETION_COPY } from '../constants/deletionCopy';
import { weeklyAllowanceForPlan } from '../supabase/functions/_shared/superMessageCatalog.ts';

describe('Super message Legal wording & Credits model (Dec 29 2026)', () => {
  it('1. Composer help text matches Legal verbatim', () => {
    expect(SUPER_MESSAGE_COPY.composerHelpText('Iris')).toBe(
      "Stand out to Iris before you match, with or without a short note. Keep it about the room or living together. They don't have to reply, and they can ignore, block or report it."
    );
  });

  it('2. Plan chart subtitle matches Legal verbatim', () => {
    expect(SUPER_MESSAGE_COPY.planChartSubtitle).toBe('Stand out before you match, with an optional note');
  });

  it('3. Composer return line matches Legal verbatim', () => {
    expect(SUPER_MESSAGE_COPY.returnLine('Iris')).toBe("If Iris can't receive it, your credit is returned.");
  });

  it('4. Composer balance & daily left lines match Legal verbatim', () => {
    expect(SUPER_MESSAGE_COPY.balanceLine(12, 2, 10)).toBe('12 Super messages left · 2 this week · 10 from packs');
    expect(SUPER_MESSAGE_COPY.dailyLeftLine(4, 5)).toBe('4 of 5 left today');
  });

  it('5. No-guarantee line matches Legal verbatim and appears in composer, pack sheet, and plan chart', () => {
    expect(SUPER_MESSAGE_COPY.noGuaranteeLine).toBe("A Super message doesn't guarantee a reply.");
    const composerSrc = fs.readFileSync(path.resolve('components/superMessage/SuperMessageComposerModal.tsx'), 'utf8');
    const chartSrc = fs.readFileSync(path.resolve('components/superMessage/SuperMessagePlanChart.tsx'), 'utf8');
    expect(composerSrc).toContain('SUPER_MESSAGE_COPY.noGuaranteeLine');
    expect(chartSrc).toContain('SUPER_MESSAGE_COPY.noGuaranteeLine');
  });

  it('6. Out of credits copy matches Legal verbatim', () => {
    expect(SUPER_MESSAGE_COPY.outOfCreditsBody).toBe(
      "You're out of Super messages. Weekly messages reset Monday at midnight ET. You can still Like, and renters can always message hosts about a listing."
    );
  });

  it('7. Pack sheet title, subtitle, and legal disclosure match Legal verbatim', () => {
    expect(SUPER_MESSAGE_COPY.packSheetTitle).toBe('Buy Super messages');
    expect(SUPER_MESSAGE_COPY.packSheetSubtitle).toBe('Choose a pack');
    expect(SUPER_MESSAGE_COPY.packSheetLegal).toBe(
      "One-time purchase, not a subscription. Pack messages don't expire. One is used only when a Super message is delivered. Unused messages can't be refunded or transferred, except where the law or the app store's refund policy requires."
    );
  });

  it('8. Purchase success copy matches Legal verbatim', () => {
    expect(SUPER_MESSAGE_COPY.purchaseSuccess(3, 15)).toBe('3 Super messages added. Your balance is now 15.');
    expect(SUPER_MESSAGE_COPY.purchaseSuccessCta).toBe('Back to message');
  });

  it('9. Purchase failed distinguishes confirmed no-charge vs unknown/pending/Ask to Buy', () => {
    expect(SUPER_MESSAGE_COPY.purchaseFailedConfirmedNoCharge).toBe("Purchase didn't go through. You weren't charged.");
    expect(SUPER_MESSAGE_COPY.purchaseFailedUnconfirmed).toBe(
      "We couldn't confirm your purchase, and no Super messages were added yet. If you were charged, they'll be added once the payment is confirmed."
    );
  });

  it('10. Plan chart disclosures & receipt email match Legal verbatim', () => {
    expect(SUPER_MESSAGE_COPY.planPaidDisclosure('$14.99', 'Settings › Plan')).toBe(
      'Billed monthly. Renews automatically at $14.99/month until you cancel. Cancel anytime in Settings › Plan.'
    );
    expect(SUPER_MESSAGE_COPY.planPaidDisclosure('$14.99', 'Apple Subscriptions')).toBe(
      'Billed monthly. Renews automatically at $14.99/month until you cancel. Cancel anytime in Apple Subscriptions.'
    );
    expect(SUPER_MESSAGE_COPY.planPaidDisclosure('$14.99', 'Google Play')).toBe(
      'Billed monthly. Renews automatically at $14.99/month until you cancel. Cancel anytime in Google Play.'
    );
    expect(SUPER_MESSAGE_COPY.planConfirmDisclosure('Plus', '$14.99', 3)).toBe(
      "Rhome Plus costs $14.99 per month and renews automatically every month until you cancel. Includes 3 Super messages a week; they reset Monday at midnight ET and don't roll over."
    );
    expect(cancelLocationForPlatform('ios')).toBe('Apple Subscriptions');
    expect(cancelLocationForPlatform('android')).toBe('Google Play');
    expect(cancelLocationForPlatform('web')).toBe('Settings › Plan');

    const receiptSrc = fs.readFileSync(path.resolve('supabase/functions/send-plan-purchase-receipt/index.ts'), 'utf8');
    expect(receiptSrc).toContain('noreply@rhomeapp.io');
    expect(receiptSrc).toContain('super_message_charging_enabled');
    expect(receiptSrc).toContain('Monday at midnight ET');
  });

  it('11. Free renter plan includes "Unlimited matches & 1:1 roommate chats"', () => {
    const freePlan = RENTER_SUPER_MESSAGE_PLANS.find((p) => p.id === 'free');
    expect(freePlan).toBeDefined();
    expect(freePlan?.features).toContain('Unlimited matches & 1:1 roommate chats');
  });

  it('12. Business host allowance is 15 and zero {business_allowance} placeholders remain', () => {
    const biz = HOST_SUPER_MESSAGE_PLANS.find((p) => p.id === 'business');
    expect(biz?.weekly).toBe(15);
    expect(weeklyAllowanceForPlan('host', 'business')).toBe(15);
    expect(weeklyAllowanceForPlan('host', 'pro')).toBe(7);
    expect(weeklyAllowanceForPlan('host', 'starter')).toBe(3);
    expect(weeklyAllowanceForPlan('renter', 'elite')).toBe(7);
    expect(weeklyAllowanceForPlan('renter', 'plus')).toBe(3);
    expect(weeklyAllowanceForPlan('renter', 'free')).toBe(0);

    const chartSrc = fs.readFileSync(path.resolve('components/superMessage/SuperMessagePlanChart.tsx'), 'utf8');
    const catalogSrc = fs.readFileSync(path.resolve('supabase/functions/_shared/superMessageCatalog.ts'), 'utf8');
    expect(chartSrc).not.toContain('{business_allowance}');
    expect(catalogSrc).not.toContain('{business_allowance}');
  });

  it('13. Host plan chart never renders "Free during beta" next to a purchasable pack', () => {
    const chartSrc = fs.readFileSync(path.resolve('components/superMessage/SuperMessagePlanChart.tsx'), 'utf8');
    expect(chartSrc).toContain('{!chargingEnabled ?');
    expect(chartSrc).toContain('{chargingEnabled ? (');
  });

  it('14. Terms & Delete Account include all required Super message credits disclosures', () => {
    expect(DELETION_COPY.confirmMessage).toContain('Unused Super messages end when you delete your account.');
    expect(DELETION_COPY.modalBody).toContain('Unused Super messages end when you delete your account.');

    const webTerms = fs.readFileSync(path.resolve('screens/web/WebTermsOfServiceScreen.tsx'), 'utf8');
    const natTerms = fs.readFileSync(path.resolve('screens/shared/TermsOfServiceScreen.tsx'), 'utf8');
    expect(webTerms).toContain('termsCreditsHeading');
    expect(natTerms).toContain('Super message credits');
    expect(natTerms).toContain('Monday at midnight ET');
    expect(natTerms).toContain("A Super message doesn't guarantee a reply.");
    expect(natTerms).toContain('deleted or permanently banned');
  });

  it('15. Plus uses plain "Recommended" label with no "best value" and no savings percentage', () => {
    expect(SUPER_MESSAGE_COPY.recommendedLabel).toBe('Recommended');
    const plus = RENTER_SUPER_MESSAGE_PLANS.find((p) => p.id === 'plus');
    expect(plus?.recommended).toBe(true);
    expect(SUPER_MESSAGE_PACKS.map((p) => p.id)).toEqual(['super_message_3', 'super_message_10']);
    expect(SUPER_MESSAGE_PACKS[0].priceLabel).toBe('$2.99');
    expect(SUPER_MESSAGE_PACKS[1].priceLabel).toBe('$7.99');
    expect(SUPER_MESSAGE_PACKS[1].perCreditHint).toBe('About $0.80 each');
    const chartSrc = fs.readFileSync(path.resolve('components/superMessage/SuperMessagePlanChart.tsx'), 'utf8');
    expect(chartSrc.toLowerCase()).not.toContain('best value');
    expect(chartSrc).not.toMatch(/saves+d+%/i);
  });

  it('Single-period [Name] rule works for names ending in "." and normal names', () => {
    expect(nameWithPeriod('Sam K.')).toBe('Sam K.');
    expect(nameWithPeriod('Bushwick Pair')).toBe('Bushwick Pair.');
    expect(SUPER_MESSAGE_COPY.recipientLabel('Sam K.')).toBe(
      'Super message from Sam K. You can reply, ignore, block or report.'
    );
    expect(SUPER_MESSAGE_COPY.recipientLabel('Bushwick Pair')).toBe(
      'Super message from Bushwick Pair. You can reply, ignore, block or report.'
    );
  });

  it('Client note validation blocks links, emails, phone numbers, payment requests, and >300 chars; allows empty note', () => {
    expect(validateSuperMessageNote('')).toBeNull();
    expect(validateSuperMessageNote('Hi! Looking for a quiet 2BR in Williamsburg starting Feb 1.')).toBeNull();
    expect(validateSuperMessageNote('a'.repeat(301))).toBeTruthy();
    expect(validateSuperMessageNote('Check https://example.com')).toBeTruthy();
    expect(validateSuperMessageNote('Email me at foo@bar.com')).toBeTruthy();
    expect(validateSuperMessageNote('Text 212-555-0199')).toBeTruthy();
    expect(validateSuperMessageNote('Send deposit on Venmo')).toBeTruthy();
  });

  it('Zero "Super Interest" strings remain in UI files', () => {
    const dirs = ['screens', 'components', 'constants', 'services'];
    const hits: string[] = [];
    const walk = (d: string) => {
      for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
        const p = path.join(d, entry.name);
        if (entry.isDirectory()) walk(p);
        else if (/.(ts|tsx)$/.test(entry.name)) {
          const text = fs.readFileSync(p, 'utf8');
          if (/super interest/i.test(text)) hits.push(p);
        }
      }
    };
    for (const d of dirs) walk(path.resolve(d));
    expect(hits).toEqual([]);
  });
});
