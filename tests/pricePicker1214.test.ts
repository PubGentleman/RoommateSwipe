import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  parseMoneyInput, formatMoneyTyping, formatMoney, formatMoneyDigits, checkRent,
  parseDepositFromDescription, splitListingDescription, stripDepositLines, resolveListingDeposit,
  depositLabel, depositDescriptionLines, checkDeposit,
  budgetToFraction, fractionToBudget, formatBudget, isNoLimitMax,
  RENT_MIN, RENT_MAX, BUDGET_NO_LIMIT,
  thumbLeftForFraction, thumbCenterForFraction, fractionForPointerX, fractionAfterDrag,
} from '../utils/money';

const root = path.resolve(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');

describe('money parsing and formatting', () => {
  it('parses typed money into whole dollars', () => {
    expect(parseMoneyInput('1850')).toBe(1850);
    expect(parseMoneyInput('$1,850')).toBe(1850);
    expect(parseMoneyInput(' 2,375 ')).toBe(2375);
    expect(parseMoneyInput('1850.75')).toBe(1850);
    expect(parseMoneyInput('')).toBeNull();
    expect(parseMoneyInput('abc')).toBeNull();
    expect(parseMoneyInput(null)).toBeNull();
    expect(parseMoneyInput(1850)).toBe(1850);
  });

  it('formats with commas while typing', () => {
    expect(formatMoneyTyping('1850')).toBe('1,850');
    expect(formatMoneyTyping('$1,85')).toBe('185');
    expect(formatMoneyTyping('007')).toBe('7');
    expect(formatMoneyTyping('')).toBe('');
    expect(formatMoneyTyping('1234567')).toBe('1,234,567');
    expect(formatMoneyDigits(50000)).toBe('50,000');
    expect(formatMoney(2375)).toBe('$2,375');
  });

  it('validates host rent $200 to $50,000 and keeps an unchanged legacy rent', () => {
    expect(RENT_MIN).toBe(200);
    expect(RENT_MAX).toBe(50000);
    expect(checkRent(1850).ok).toBe(true);
    expect(checkRent(200).ok).toBe(true);
    expect(checkRent(50000).ok).toBe(true);
    expect(checkRent(199).ok).toBe(false);
    expect(checkRent(50001).ok).toBe(false);
    expect(checkRent(null).ok).toBe(false);
    expect(checkRent(0).ok).toBe(false);
    // legacy rent outside the range is kept if unchanged, rejected if the host changes it to another out-of-range value
    expect(checkRent(150, 150).ok).toBe(true);
    expect(checkRent(150, 2000).ok).toBe(false);
    // odd rents are not rounded
    expect(checkRent(2375).value).toBe(2375);
  });
});

describe('security deposit modes and NY cap', () => {
  it('reads legacy description lines', () => {
    expect(parseDepositFromDescription('Nice\n\nSecurity Deposit: $1,500\n\nHouse Rules: quiet')).toEqual({ mode: 'amount', amount: 1500 });
    expect(parseDepositFromDescription('Nice\n\nDeposit: Required')).toEqual({ mode: 'required', amount: null });
    expect(parseDepositFromDescription('Nice\n\nDeposit: None')).toEqual({ mode: 'none', amount: null });
    expect(parseDepositFromDescription('Nice place')).toEqual({ mode: null, amount: null });
  });

  it('splits description, deposit and house rules', () => {
    const r = splitListingDescription('Nice place\n\nSecurity Deposit: $1,850\n\nHouse Rules: quiet');
    expect(r.description).toBe('Nice place');
    expect(r.deposit).toEqual({ mode: 'amount', amount: 1850 });
    expect(r.houseRules).toBe('quiet');
    expect(stripDepositLines('Nice\n\nDeposit: Required')).toBe('Nice');
  });

  it('prefers draft 186 columns, falls back to description lines', () => {
    expect(resolveListingDeposit({ deposit_mode: 'required', security_deposit: null, description: 'x' })).toEqual({ mode: 'required', amount: null });
    expect(resolveListingDeposit({ deposit_mode: 'amount', security_deposit: 1850 })).toEqual({ mode: 'amount', amount: 1850 });
    expect(resolveListingDeposit({ deposit_mode: 'none' })).toEqual({ mode: 'none', amount: null });
    expect(resolveListingDeposit({ deposit_mode: null, description: 'a\n\nSecurity Deposit: $900' })).toEqual({ mode: 'amount', amount: 900 });
    expect(resolveListingDeposit({ description: 'a' })).toEqual({ mode: null, amount: null });
  });

  it('labels for renters', () => {
    expect(depositLabel({ mode: 'amount', amount: 1850 })).toBe('Deposit: $1,850');
    expect(depositLabel({ mode: 'required', amount: null })).toBe('Deposit required');
    expect(depositLabel({ mode: 'none', amount: null })).toBe('No deposit');
    expect(depositLabel({ mode: null, amount: null })).toBeNull();
  });

  it('description lines for the pre-migration fallback round-trip', () => {
    for (const dep of [{ mode: 'amount', amount: 1850 }, { mode: 'required', amount: null }, { mode: 'none', amount: null }] as const) {
      const text = 'Body\n\n' + depositDescriptionLines(dep as any).join('\n\n');
      expect(parseDepositFromDescription(text)).toEqual(dep);
    }
    expect(depositDescriptionLines({ mode: null, amount: null })).toEqual([]);
  });

  it('blocks a deposit above one month of rent, with the NY note', () => {
    expect(checkDeposit({ mode: 'amount', amount: 2000 }, 2000).ok).toBe(true);
    const over = checkDeposit({ mode: 'amount', amount: 2001 }, 2000);
    expect(over.ok).toBe(false);
    expect(over.message).toMatch(/NY law caps security deposits at one month's rent/);
    expect(checkDeposit({ mode: 'amount', amount: null }, 2000).ok).toBe(false);
    expect(checkDeposit({ mode: 'required', amount: null }, 2000).ok).toBe(true);
    expect(checkDeposit({ mode: 'none', amount: null }, 2000).ok).toBe(true);
    expect(checkDeposit({ mode: null, amount: null }, 2000).ok).toBe(true);
    // unchanged legacy amount above the cap is kept
    expect(checkDeposit({ mode: 'amount', amount: 4000 }, 2000, { mode: 'amount', amount: 4000 }).ok).toBe(true);
    expect(checkDeposit({ mode: 'amount', amount: 4000 }, 2000, { mode: 'amount', amount: 3000 }).ok).toBe(false);
  });
});

describe('budget slider value mapping', () => {
  it('maps values to track positions', () => {
    expect(budgetToFraction(0)).toBe(0);
    expect(budgetToFraction(5000)).toBe(0.5);
    expect(budgetToFraction(10000)).toBe(1);
    expect(budgetToFraction(BUDGET_NO_LIMIT, 'max')).toBe(1);
    expect(budgetToFraction(25000)).toBe(1);
    expect(budgetToFraction(null, 'max')).toBe(1);
    expect(budgetToFraction(null, 'min')).toBe(0);
  });

  it('maps positions back, snapped to $50; top is no limit for max and $10,000 for min', () => {
    expect(fractionToBudget(0, 'min')).toBe(0);
    expect(fractionToBudget(0.5, 'min')).toBe(5000);
    expect(fractionToBudget(0.1234, 'min') % 50).toBe(0);
    expect(fractionToBudget(1, 'max')).toBe(BUDGET_NO_LIMIT);
    expect(fractionToBudget(1, 'min')).toBe(10000);
    expect(fractionToBudget(-1, 'max')).toBe(0);
    expect(fractionToBudget(2, 'max')).toBe(BUDGET_NO_LIMIT);
  });

  it('labels and keeps the existing no-limit value 10001', () => {
    expect(BUDGET_NO_LIMIT).toBe(10001);
    expect(formatBudget(10001)).toBe('$10,000+');
    expect(formatBudget(1850)).toBe('$1,850');
    expect(formatBudget(10000)).toBe('$10,000');
    expect(isNoLimitMax(10001)).toBe(true);
    expect(isNoLimitMax(null)).toBe(true);
    expect(isNoLimitMax(3000)).toBe(false);
  });
});

describe('wiring', () => {
  it('host forms and booking offer no longer use the option lists, and the offer defaults to 1x rent', () => {
    for (const f of ['screens/host/CreateEditListingScreen.tsx', 'components/BookingOfferModal.tsx']) {
      const src = read(f);
      expect(src).not.toMatch(/SinglePricePicker|RENT_OPTIONS|DEPOSIT_OPTIONS|normalizeToOption/);
    }
    const offer = read('components/BookingOfferModal.tsx');
    expect(offer).toMatch(/useState<number \| null>\(initialRent\)/);
    expect(offer).not.toMatch(/\* 2/);
    expect(read('screens/web/WebCreateListingScreen.tsx')).toMatch(/web-deposit-section/);
  });

  it('renter budget screens use the range slider and saved filters are not rounded', () => {
    for (const f of [
      'screens/auth/components/PreferencesStep.tsx',
      'screens/renter/onboarding/RoommateOnboardingScreen.tsx',
      'screens/renter/onboarding/PlaceSeekerOnboardingScreen.tsx',
      'screens/shared/ApartmentPreferencesScreen.tsx',
      'screens/shared/ProfileQuestionnaireScreen.tsx',
      'components/AdvancedFilterSheet.tsx',
      'components/RoommateFilterSheet.tsx',
      'screens/web/WebExploreScreen.tsx',
      'screens/web/WebRoommateOnboardingScreen.tsx',
      'screens/web/WebPlaceSeekerOnboardingScreen.tsx',
      'screens/web/WebApartmentPreferencesScreen.tsx',
      'screens/web/WebRoommatesScreen.tsx',
      'screens/web/WebGroupSwipeScreen.tsx',
    ]) {
      const src = read(f);
      expect(src, f).toMatch(/BudgetRangeSlider/);
      expect(src, f).not.toMatch(/<PricePickerPair/);
    }
    expect(read('components/RoommateFilterSheet.tsx')).not.toMatch(/normalizeToOption/);
  });

  it('slider is JS only (gesture-handler + reanimated), no new native module', () => {
    const src = read('components/BudgetRangeSlider.tsx');
    expect(src).toMatch(/react-native-gesture-handler/);
    expect(src).toMatch(/react-native-reanimated/);
    const pkg = JSON.parse(read('package.json'));
    expect(pkg.dependencies['@react-native-community/slider']).toBeTruthy();
  });

  it('listing detail screens show the deposit line', () => {
    for (const f of ['screens/renter/ExploreScreen.tsx', 'screens/web/WebListingDetailScreen.tsx', 'screens/web/WebHostListingDetailScreen.tsx']) {
      expect(read(f), f).toMatch(/DepositLine/);
    }
    expect(read('screens/host/HostListingDetailScreen.tsx')).toMatch(/depositLabelForProperty/);
  });

  it('draft 186 is additive and has a rollback', () => {
    const sql = read('supabase/drafts/fixes/186_listing_deposit_columns.sql');
    expect(sql).toMatch(/add column if not exists deposit_mode text/);
    expect(sql).toMatch(/add column if not exists security_deposit integer/);
    expect(sql).toMatch(/security_deposit <= rent/);
    expect(sql).not.toMatch(/drop column/i);
    const rb = read('supabase/drafts/fixes/186_listing_deposit_columns.rollback.sql');
    expect(rb).toMatch(/drop column if exists security_deposit/);
    expect(rb).toMatch(/drop column if exists deposit_mode/);
  });
});

describe('budget slider handles stay inside the track (pre-ship fix)', () => {
  const THUMB = 28;
  // Track widths: 1280px page (card ~ 560) and 420px phone with 16px side padding and no track margin (388).
  for (const trackWidth of [560, 388, 300, 28]) {
    it(`both handles fully inside a ${trackWidth}px track at every fraction, incl. no limit`, () => {
      for (const f of [0, 0.01, 0.25, 0.5, 0.75, 0.99, 1, budgetToFraction(BUDGET_NO_LIMIT, 'max')]) {
        const left = thumbLeftForFraction(f, trackWidth, THUMB);
        expect(left).toBeGreaterThanOrEqual(0);
        expect(left + Math.min(THUMB, trackWidth)).toBeLessThanOrEqual(trackWidth + 1e-9);
      }
      expect(thumbLeftForFraction(0, trackWidth, THUMB)).toBe(0);
      expect(thumbLeftForFraction(budgetToFraction(BUDGET_NO_LIMIT, 'max'), trackWidth, THUMB)).toBeCloseTo(Math.max(0, trackWidth - THUMB));
      // Fill never runs past the track.
      const end = thumbCenterForFraction(1, trackWidth, THUMB);
      expect(end).toBeLessThanOrEqual(trackWidth);
      expect(thumbCenterForFraction(0, trackWidth, THUMB)).toBeGreaterThanOrEqual(0);
    });
  }

  it('tap and drag map back to the same fraction as the handle position', () => {
    const w = 388;
    for (const f of [0, 0.3, 0.5, 1]) {
      expect(fractionForPointerX(thumbCenterForFraction(f, w, THUMB), w, THUMB)).toBeCloseTo(f);
    }
    expect(fractionForPointerX(-50, w, THUMB)).toBe(0);
    expect(fractionForPointerX(w + 50, w, THUMB)).toBe(1);
    expect(fractionAfterDrag(0.5, w - THUMB, w, THUMB)).toBe(1);
    expect(fractionAfterDrag(1, -(w - THUMB), w, THUMB)).toBe(0);
    expect(fractionAfterDrag(0.2, 1e6, w, THUMB)).toBe(1);
  });

  it('component uses the clamped geometry and no longer offsets thumbs past the track', () => {
    const src = read('components/BudgetRangeSlider.tsx');
    expect(src).toMatch(/thumbLeftForFraction\(minF\.value/);
    expect(src).toMatch(/thumbLeftForFraction\(maxF\.value/);
    expect(src).not.toMatch(/\* widthSV\.value - THUMB \/ 2/);
  });
});

describe('ProfileQuestionnaireScreen budget validation (pre-ship fix)', () => {
  const src = () => read('screens/shared/ProfileQuestionnaireScreen.tsx');
  it('empty Max (no limit) passes, other checks kept', () => {
    const s = src();
    const step = s.split("case 'budgetLocation': {")[1].split("case 'dealbreakers'")[0];
    expect(step).toMatch(/const maxIsNoLimit = !budget\.trim\(\) \|\| budgetMaxNum >= BUDGET_NO_LIMIT;/);
    expect(step).toMatch(/if \(!maxIsNoLimit && budgetMaxNum < 100\)/);
    expect(step).toMatch(/Please set a maximum budget of at least \$100/);
    expect(step).toMatch(/if \(!maxIsNoLimit && budgetMinNum > budgetMaxNum\)/);
    expect(step).toMatch(/Please select a city/);
  });
  it('step completion treats empty Max as no limit', () => {
    expect(src()).toMatch(/case 'budgetLocation': return \(!budget\.trim\(\) \|\| parseInt\(budget\) >= 100/);
  });
  it('slider still writes an empty string for no limit', () => {
    expect(src()).toMatch(/onMaxChange=\{\(v\) => setBudget\(v >= BUDGET_NO_LIMIT \? '' : String\(v\)\)\}/);
  });
});
