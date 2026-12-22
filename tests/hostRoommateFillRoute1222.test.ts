
/**
 * "Fill in my roommate profile" routing (flag-livein-1222).
 * The button used to always open the profile questionnaire, which has no budget or neighborhood fields for hosts
 * (and none for anyone while MATCHING_GAPS_ENABLED is off). It now goes to the screen that has the missing fields.
 */
import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { roommateProfileMissingSteps, type RoommateProfileStep } from '../supabase/functions/_shared/hostRoommate';

vi.mock('../lib/supabase', () => ({ supabase: { from: () => ({}), rpc: async () => ({ data: null, error: null }) } }));
vi.mock('../lib/publicColumns', () => ({ fetchMyUserRow: async () => ({ data: null, error: null }), fetchMyProfileRow: async () => ({ data: null, error: null }) }));
vi.mock('../services/listingService', () => ({ updateListing: async () => ({}) }));

import { roommateProfileFillTarget, roommateProfileFillRoute } from '../services/hostRoommateService';

const read = (p: string) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');

describe('roommateProfileFillTarget: every branch', () => {
  const cases: [RoommateProfileStep[], 'apartment_preferences' | 'questionnaire'][] = [
    [['budget'], 'apartment_preferences'],
    [['neighborhoods'], 'apartment_preferences'],
    [['budget', 'neighborhoods'], 'apartment_preferences'],
    [['photo', 'budget'], 'apartment_preferences'],
    [['budget', 'lifestyle'], 'apartment_preferences'],
    [['photo', 'neighborhoods', 'lifestyle'], 'apartment_preferences'],
    [['photo', 'budget', 'neighborhoods', 'lifestyle'], 'apartment_preferences'],
    [['photo'], 'questionnaire'],
    [['lifestyle'], 'questionnaire'],
    [['photo', 'lifestyle'], 'questionnaire'],
  ];
  for (const [missing, target] of cases) {
    it(missing.join('+') + ' -> ' + target, () => {
      expect(roommateProfileFillTarget(missing)).toBe(target);
    });
  }
  it('nothing missing (or no list) -> questionnaire', () => {
    expect(roommateProfileFillTarget([])).toBe('questionnaire');
    expect(roommateProfileFillTarget(null)).toBe('questionnaire');
    expect(roommateProfileFillTarget(undefined)).toBe('questionnaire');
  });
});

describe('roommateProfileFillRoute: web and native route names', () => {
  it('web', () => {
    expect(roommateProfileFillRoute(['budget', 'neighborhoods'], 'web')).toBe('WebApartmentPreferences');
    expect(roommateProfileFillRoute(['neighborhoods'], 'web')).toBe('WebApartmentPreferences');
    expect(roommateProfileFillRoute(['lifestyle'], 'web')).toBe('WebProfileQuestionnaire');
    expect(roommateProfileFillRoute(['photo'], 'web')).toBe('WebProfileQuestionnaire');
  });
  it('native (ios / android)', () => {
    for (const os of ['native', 'ios', 'android']) {
      expect(roommateProfileFillRoute(['budget'], os)).toBe('ApartmentPreferences');
      expect(roommateProfileFillRoute(['photo', 'lifestyle'], os)).toBe('ProfileQuestionnaire');
    }
  });
});

describe('end to end from the readiness helper', () => {
  const complete = { photos: ['p.jpg'], budget_max: 1800, preferred_neighborhoods: ['Bushwick'], cleanliness: 4, sleep_schedule: 'night_owl' };
  it('HOST1/HOST2 shape (budget + neighborhoods missing) -> Apartment preferences', () => {
    const m = roommateProfileMissingSteps({ ...complete, budget_max: 0, preferred_neighborhoods: [] });
    expect(m).toEqual(['budget', 'neighborhoods']);
    expect(roommateProfileFillRoute(m, 'web')).toBe('WebApartmentPreferences');
    expect(roommateProfileFillRoute(m, 'ios')).toBe('ApartmentPreferences');
  });
  it('only lifestyle missing -> questionnaire', () => {
    const m = roommateProfileMissingSteps({ ...complete, cleanliness: null, sleep_schedule: null });
    expect(m).toEqual(['lifestyle']);
    expect(roommateProfileFillRoute(m, 'web')).toBe('WebProfileQuestionnaire');
    expect(roommateProfileFillRoute(m, 'ios')).toBe('ProfileQuestionnaire');
  });
  it('only photo missing -> questionnaire', () => {
    const m = roommateProfileMissingSteps({ ...complete, photos: [] });
    expect(m).toEqual(['photo']);
    expect(roommateProfileFillRoute(m, 'web')).toBe('WebProfileQuestionnaire');
  });
});

describe('wiring', () => {
  it('the shared switch (web + native Profile) uses the route helper instead of always opening the questionnaire', () => {
    const c = read('components/HostRoommateProfileSwitch.tsx');
    expect(c).toContain("roommateProfileFillRoute(state.missing, Platform.OS === 'web' ? 'web' : 'native')");
    expect(c).not.toContain("navigation.navigate('WebProfileQuestionnaire' as any)");
    expect(read('screens/web/WebProfileScreen.tsx')).toContain('<HostRoommateProfileSwitch');
    expect(read('screens/shared/ProfileScreen.tsx')).toContain('<HostRoommateProfileSwitch');
  });
  it('the target routes exist on web and native, and web Apartment preferences has budget + neighborhood fields', () => {
    expect(read('navigation/RootNavigator.tsx')).toContain('name="WebApartmentPreferences"');
    expect(read('navigation/RootNavigator.tsx')).toContain('name="WebProfileQuestionnaire"');
    expect(read('navigation/ProfileStackNavigator.tsx')).toContain('name="ApartmentPreferences"');
    expect(read('navigation/ProfileStackNavigator.tsx')).toContain('name="ProfileQuestionnaire"');
    const w = read('screens/web/WebApartmentPreferencesScreen.tsx');
    expect(w).toContain('budget_max');
    expect(w).toContain('preferred_neighborhoods');
  });
});

describe('budget saved by the native Apartment preferences screen counts', () => {
  const base = { photos: ['p.jpg'], preferred_neighborhoods: ['Bushwick'], cleanliness: 4 };
  it('budget_per_person_max only -> budget not missing', () => {
    expect(roommateProfileMissingSteps({ ...base, budget_max: 0, budget_per_person_max: 2000 })).toEqual([]);
  });
  it('budget_per_person_min only -> budget not missing', () => {
    expect(roommateProfileMissingSteps({ ...base, budget_per_person_min: 1000 })).toEqual([]);
  });
  it('no budget anywhere -> budget missing', () => {
    expect(roommateProfileMissingSteps({ ...base, budget_max: 0, budget_per_person_max: null })).toEqual(['budget']);
  });
});
