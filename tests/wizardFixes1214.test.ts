import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  maxExistingRoommates, nextExistingRoommates, prevExistingRoommates, clampExistingRoommates,
  isAtExistingRoommatesCap, existingRoommatesCapHint,
} from '../utils/listingOccupancy';
import {
  ALL_AMENITIES, normalizeLegacyAmenity, matchAmenityText, getHostAmenities,
  getRenterPreferenceAmenities, amenityDisplayLabel, amenityIcon,
} from '../constants/amenities';
import { MUST_HAVES, listingHasMustHave } from '../utils/wholeApartment';

const root = path.resolve(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');

describe('price / deposit picker (Dec 14)', () => {
  it('no longer uses the native wheel picker', () => {
    const src = read('components/PricePicker.tsx');
    expect(src).not.toMatch(/@react-native-picker\/picker/);
    expect(src).toMatch(/option-picker-field/);
    expect(src).toMatch(/option-picker-sheet/);
    expect(src).toMatch(/option-picker-backdrop/);
    expect(src).toMatch(/useSafeAreaInsets/);
    // web keeps a <select>
    expect(src).toMatch(/createElement\('select'/);
  });

  it('deposit options are None plus $500 steps (then $1,000 steps from $5,000)', () => {
    const src = read('components/PricePicker.tsx');
    const block = src.slice(src.indexOf('const DEPOSIT_OPTIONS'));
    expect(block).toMatch(/\{ label: 'None', value: 0 \}/);
    expect(block).toMatch(/for \(let v = 500; v <= 20000; v \+= v < 5000 \? 500 : 1000\)/);
  });

  it('exports label/index helpers used by the native field and sheet', () => {
    const src = read('components/PricePicker.tsx');
    expect(src).toMatch(/export function optionLabel/);
    expect(src).toMatch(/export function selectedOptionIndex/);
    expect(src).toMatch(/scrollTo\(\{ y, animated: false \}\)/);
  });

  it('edit flow parses a saved deposit back to an option', () => {
    const desc = 'Nice place\n\nSecurity Deposit: $1,500\n\nHouse Rules: quiet';
    const after = desc.split('\n\nSecurity Deposit:')[1].split('\n\nHouse Rules:')[0];
    const depVal = parseInt(after.trim().replace('$', '').replace(/,/g, ''));
    const wiz = read('screens/host/CreateEditListingScreen.tsx');
    expect(wiz).toMatch(/Security Deposit: \$\$\{securityDeposit\.toLocaleString\(\)\}/);
    expect(wiz).toMatch(/split\('\\n\\nSecurity Deposit:'\)/);
  });
});

describe('existing roommates stepper cap', () => {
  it('1 bedroom, host not living in: cap is 0 (the reported case) and + stays at 0', () => {
    expect(maxExistingRoommates(1, false)).toBe(0);
    expect(nextExistingRoommates(0, 1, false)).toBe(0);
    expect(isAtExistingRoommatesCap(0, 1, false)).toBe(true);
    expect(existingRoommatesCapHint(1, false)).toMatch(/Add more bedrooms to add existing roommates \(at least 1 room must stay available\)/);
  });

  it('1 bedroom, host lives in: cap is 0', () => {
    expect(maxExistingRoommates(1, true)).toBe(0);
    expect(existingRoommatesCapHint(1, true)).toMatch(/you living here/);
  });

  it('bedrooms > 1 increments correctly', () => {
    expect(maxExistingRoommates(2, false)).toBe(1);
    let n = 0;
    n = nextExistingRoommates(n, 2, false);
    expect(n).toBe(1);
    n = nextExistingRoommates(n, 2, false);
    expect(n).toBe(1);
    expect(maxExistingRoommates(3, true)).toBe(1);
    expect(nextExistingRoommates(0, 3, true)).toBe(1);
    expect(nextExistingRoommates(1, 3, true)).toBe(1);
    let m = 0;
    for (let i = 0; i < 5; i++) m = nextExistingRoommates(m, 4, false);
    expect(m).toBe(3);
    expect(prevExistingRoommates(0)).toBe(0);
    expect(prevExistingRoommates(2)).toBe(1);
  });

  it('professional Current Occupants: bedrooms - 1', () => {
    expect(maxExistingRoommates(1, false, true)).toBe(0);
    expect(maxExistingRoommates(3, true, true)).toBe(2);
    expect(existingRoommatesCapHint(1, false, true)).toMatch(/current occupants/);
  });

  it('clamps down when bedrooms drop', () => {
    expect(clampExistingRoommates(3, 2, false)).toBe(1);
    expect(clampExistingRoommates(2, 1, false)).toBe(0);
  });

  it('wizard uses functional updates and disables + at the cap with a hint', () => {
    const wiz = read('screens/host/CreateEditListingScreen.tsx');
    expect(wiz).not.toMatch(/Math\.min\(maxExisting, existingRoommatesCount \+ 1\)/);
    expect(wiz).not.toMatch(/Math\.min\(max, existingRoommatesCount \+ 1\)/);
    expect((wiz.match(/capHint: existingRoommatesCapHint/g) || []).length).toBe(2);
    expect(wiz).toMatch(/disabled=\{!canInc\}/);
  });

  it('bedrooms are asked before existing roommates (step 4 pricing before step 5 living)', () => {
    const wiz = read('screens/host/CreateEditListingScreen.tsx');
    expect(wiz.indexOf("key: 'pricing'")).toBeLessThan(wiz.indexOf("key: 'living'"));
  });
});

describe('Virtual Doorman amenity', () => {
  it('is listed right after Doorman under building amenities', () => {
    const i = ALL_AMENITIES.findIndex(a => a.id === 'doorman');
    expect(ALL_AMENITIES[i + 1].id).toBe('virtual_doorman');
    expect(ALL_AMENITIES[i + 1].category).toBe('building_amenities');
    expect(ALL_AMENITIES[i + 1].icon).toBeTruthy();
    expect(getHostAmenities().some(a => a.id === 'virtual_doorman')).toBe(true);
    const prefs = getRenterPreferenceAmenities().map(a => a.id);
    expect(prefs.indexOf('virtual_doorman')).toBe(prefs.indexOf('doorman') + 1);
  });

  it('normalizes separately from Doorman in both directions', () => {
    expect(normalizeLegacyAmenity('Virtual Doorman')).toBe('virtual_doorman');
    expect(normalizeLegacyAmenity('virtual_doorman')).toBe('virtual_doorman');
    expect(normalizeLegacyAmenity('virtual doorman')).toBe('virtual_doorman');
    expect(normalizeLegacyAmenity('Doorman')).toBe('doorman');
    expect(normalizeLegacyAmenity('doorman')).toBe('doorman');
    expect(normalizeLegacyAmenity('24h doorman')).toBe('doorman');
    expect(matchAmenityText('Virtual Doorman building')).toBe('virtual_doorman');
    expect(matchAmenityText('Doorman')).toBe('doorman');
  });

  it('must-haves do not cross-match', () => {
    expect(MUST_HAVES.some(m => m.key === 'virtual_doorman')).toBe(true);
    expect(listingHasMustHave('doorman', ['virtual_doorman'])).toBe(false);
    expect(listingHasMustHave('doorman', ['Virtual Doorman'])).toBe(false);
    expect(listingHasMustHave('doorman', ['Doorman'])).toBe(true);
    expect(listingHasMustHave('doorman', ['doorman'])).toBe(true);
    expect(listingHasMustHave('virtual_doorman', ['doorman'])).toBe(false);
    expect(listingHasMustHave('virtual_doorman', ['Doorman'])).toBe(false);
    expect(listingHasMustHave('virtual_doorman', ['virtual_doorman'])).toBe(true);
    expect(listingHasMustHave('virtual_doorman', ['Virtual Doorman'])).toBe(true);
  });

  it('display label and icon', () => {
    expect(amenityDisplayLabel('virtual_doorman')).toBe('Virtual Doorman');
    expect(amenityDisplayLabel('Doorman')).toBe('Doorman');
    expect(amenityIcon('virtual_doorman')).toBe('camera');
    expect(amenityIcon('doorman')).toBe('shield');
  });

  it('appears in web listing form and nice-to-haves and phone nice-to-haves', () => {
    expect(read('screens/web/WebCreateListingScreen.tsx')).toMatch(/'Doorman', 'Virtual Doorman'/);
    expect(read('screens/web/WebPlaceSeekerOnboardingScreen.tsx')).toMatch(/'Doorman', 'Virtual Doorman'/);
    expect(read('screens/renter/onboarding/PlaceSeekerOnboardingScreen.tsx')).toMatch(/id: 'virtual_doorman'/);
  });
});

describe('return to review after editing from Review', () => {
  it('phone wizard: edit links enter return mode, button label, back returns', () => {
    const wiz = read('screens/host/CreateEditListingScreen.tsx');
    expect(wiz).toMatch(/onPress=\{\(\) => editFromReview\(stepKey\)\}/);
    expect(wiz).toMatch(/Save & return to review/);
    expect(wiz).toMatch(/if \(returnToReview && steps\[currentStep\]\?\.key !== 'review'\) \{\s*goBackToReview\(\);/);
    expect(wiz).toMatch(/firstInvalidLaterStep/);
  });

  it('web wizard: review edit links and return mode', () => {
    const web = read('screens/web/WebCreateListingScreen.tsx');
    expect(web).toMatch(/web-review-edit-links/);
    expect(web).toMatch(/Save & return to review/);
    expect(web).toMatch(/if \(returnToReview && step !== REVIEW_STEP\) \{ backToReview\(\); return; \}/);
  });
});
