import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { GENDER_PREFERENCES_ENABLED } from '../constants/featureFlags';
import { GENDER_PREFERENCES_ENABLED as SHARED } from '../supabase/functions/_shared/featureFlags.ts';
import { isGroupGenderCompatible } from '../utils/groupUtils';
import { checkGenderCompliance } from '../utils/matchingAlgorithm';

const read = (p: string) => fs.readFileSync(path.resolve(__dirname, '..', p), 'utf8');

describe('gender-PREFERENCE features are OFF by default (Elon, Dec 2 2026)', () => {
  it('one constant, default false, shared by the app and the Edge Functions', () => {
    expect(SHARED).toBe(false);
    expect(GENDER_PREFERENCES_ENABLED).toBe(false);
  });

  it('listing gender rule is not applied: a women-only listing is compatible with any group', () => {
    expect(isGroupGenderCompatible([{ gender: 'male' }, { gender: 'nonbinary' }], 'female_only')).toEqual({ compatible: true });
  });

  it('household gender preference is not applied to groups, even for members who opted in', () => {
    const m = (id: string, gender: string, pref: string) => ({ id, gender, household_gender_preference: pref, gender_filter_opt_in: true, profileData: {} }) as any;
    expect(checkGenderCompliance([m('a', 'woman', 'female_only'), m('b', 'man', 'any'), m('c', '', 'same_gender')])).toBe(true);
  });

  it('every UI surface is behind the flag (settings, filters, badges, onboarding steps, dealbreaker options, completion tip)', () => {
    const guarded: Record<string, RegExp[]> = {
      'screens/shared/ProfileQuestionnaireScreen.tsx': [/GENDER_PREFERENCES_ENABLED \? \(\s*<>\s*<View style=\{\{ height: 20 \}\} \/>\s*\{renderSectionLabel\('Household gender preference'\)\}/, /GENDER_PREFERENCES_ENABLED \? \[\s*\{ value: 'same_sex_only'/],
      'components/AdvancedFilterSheet.tsx': [/GENDER_PREFERENCES_ENABLED \? \(\s*<>\s*<Text style=\{styles\.subLabel\}>Gender preference/],
      'screens/renter/PiAutoMatchSettingsScreen.tsx': [/GENDER_PREFERENCES_ENABLED \? \(\s*<View style=\{styles\.prefSection\}>[\s\S]{0,200}Household Gender Preference/],
      'screens/web/WebPiAutoMatchSettingsScreen.tsx': [/GENDER_PREFERENCES_ENABLED \? <ChipGroup label="Household gender preference"/],
      'screens/host/CreateEditListingScreen.tsx': [/genderPreferenceAllowed = GENDER_PREFERENCES_ENABLED && /],
      'components/ProfileCompletionCard.tsx': [/GENDER_PREFERENCES_ENABLED \? \[\{\s*key: 'genderPreference'/],
      'screens/renter/onboarding/RoommateOnboardingScreen.tsx': [/GENDER_PREF_STEP && !GENDER_PREFERENCES_ENABLED/],
      'screens/web/WebRoommateOnboardingScreen.tsx': [/GENDER_STEP && !GENDER_PREFERENCES_ENABLED/],
      'screens/renter/ExploreScreen.tsx': [/GENDER_PREFERENCES_ENABLED && item\.preferred_tenant_gender === 'female_only'/, /GENDER_PREFERENCES_ENABLED && filters\.genderPreference/],
    };
    for (const [f, res] of Object.entries(guarded)) for (const re of res) expect(read(f), `${f} ${re}`).toMatch(re);
  });

  it('no logic applies the preferences while off: deck, group assembly, host matching, listing read', () => {
    expect(read('services/discoverService.ts')).toMatch(/if \(!GENDER_PREFERENCES_ENABLED\) return false;/);
    expect(read('services/discoverService.ts')).toMatch(/viewerOptedIn: GENDER_PREFERENCES_ENABLED && /);
    expect(read('supabase/functions/pi-auto-assemble/index.ts')).toMatch(/if \(!GENDER_PREFERENCES_ENABLED\) return true;/);
    expect(read('supabase/functions/pi-host-matchmaker/index.ts')).toMatch(/GENDER_PREFERENCES_ENABLED \? effectiveTenantGenderPreference\(listing, hostRow\?\.host_type\) : 'any'/);
    expect(read('services/listingService.ts')).toMatch(/GENDER_PREFERENCES_ENABLED \? effectiveTenantGenderPreference\(l\) : 'any'/);
  });
});

describe('stored preferences are never deleted or silently overwritten while off', () => {
  // Every client write of these three columns must be conditional on the flag. Reads (select lists, mappers) are fine.
  const writers = [
    'screens/shared/ProfileQuestionnaireScreen.tsx', 'screens/web/WebPiAutoMatchSettingsScreen.tsx', 'screens/web/WebRoommateOnboardingScreen.tsx',
    'screens/renter/onboarding/RoommateOnboardingScreen.tsx', 'screens/host/CreateEditListingScreen.tsx',
  ];
  it('save payloads include the fields only when the flag is on', () => {
    const q = read('screens/shared/ProfileQuestionnaireScreen.tsx');
    expect((q.match(/\.\.\.\(GENDER_PREFERENCES_ENABLED \? \{ household_gender_preference: householdGenderPref \} : \{\}\)/g) || []).length).toBe(3);
    expect(q).not.toMatch(/^\s*household_gender_preference: householdGenderPref,/m);
    expect(read('screens/web/WebPiAutoMatchSettingsScreen.tsx')).toMatch(/\.\.\.\(GENDER_PREFERENCES_ENABLED \? \{ household_gender_preference: /);
    expect(read('screens/web/WebRoommateOnboardingScreen.tsx')).toMatch(/\.\.\.\(GENDER_PREFERENCES_ENABLED \? \{ household_gender_preference: gender as any \} : \{\}\)/);
    const nat = read('screens/renter/onboarding/RoommateOnboardingScreen.tsx');
    expect(nat).toMatch(/if \(GENDER_PREFERENCES_ENABLED\) \{\s*if \(genderPreference\) profileFields\.household_gender_preference[\s\S]{0,200}profileFields\.gender_filter_opt_in/);
    expect(nat).toMatch(/GENDER_PREFERENCES_ENABLED && genderPreference/);
    expect(read('screens/host/CreateEditListingScreen.tsx')).toMatch(/\.\.\.\(GENDER_PREFERENCES_ENABLED \? \{ preferred_tenant_gender: gatedTenantGenderPreference/);
  });
  it('no other client file writes the three columns', () => {
    const all: string[] = [];
    const walk = (d: string) => { for (const e of fs.readdirSync(path.resolve(__dirname, '..', d), { withFileTypes: true })) { const rel = `${d}/${e.name}`; if (e.isDirectory()) walk(rel); else if (/\.(ts|tsx)$/.test(e.name)) all.push(rel); } };
    ['screens', 'components', 'services', 'contexts', 'utils', 'lib'].forEach(walk);
    const writePattern = /(household_gender_preference|gender_filter_opt_in|preferred_tenant_gender)\s*[:=]\s*(?!\s*(profile\?|p\.|l\.|row|out\.|gated|\w+\.\w+ \|\|))/;
    const offenders = all.filter((f) => !writers.includes(f)).filter((f) => {
      const src = read(f);
      return src.split('\n').some((l) => writePattern.test(l) && /\.(update|insert|upsert)\(|updateUser\(|updateProfile\(|userUpdates|profileFields/.test(l));
    });
    expect(offenders).toEqual([]);
  });
  it('no migration or draft in this change touches the stored values', () => {
    for (const f of fs.readdirSync(path.resolve(__dirname, '../supabase/drafts/fixes')).filter((x) => /^37_.*\.sql$/.test(x))) {
      expect(read(`supabase/drafts/fixes/${f}`).replace(/--.*$/gm, '')).not.toMatch(/household_gender_preference|gender_filter_opt_in|preferred_tenant_gender/);
    }
  });
});
