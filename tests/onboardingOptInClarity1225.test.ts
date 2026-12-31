// Dec 25 2026: clearer optional onboarding opt-in prompts. Every optional sensitive switch stays separate and OFF by default,
// is never tied to Terms acceptance, and says what it does, why, and where to change it later.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  EMPTY_MATCHING_EXTRAS, matchingExtrasToProfileUpdates, matchingExtrasFromProfile,
} from '../components/MatchingExtrasOptIn';
import { genderOptInSavedFields, genderOptInFromStored } from '../components/RoommateGenderOptIn';
import { CONSENT_COPY, TERMS_VERSION } from '../utils/legalConsent';
import { GENDER_PRIVACY_LINE } from '../constants/genderFieldCopy';
import { HOST_HIDDEN_RENTER_COLUMNS, HOST_HIDDEN_RENTER_PROFILE_COLUMNS } from '../lib/publicColumns';

const root = path.resolve(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');

describe('optional opt-ins: default OFF and separate from the Terms', () => {
  it('age range and both zodiac switches start off and save as off', () => {
    expect(EMPTY_MATCHING_EXTRAS).toEqual({
      ageRangeEnabled: false, preferredAgeMin: '', preferredAgeMax: '', zodiacSign: '', zodiacShow: false, zodiacCount: false,
    });
    expect(matchingExtrasToProfileUpdates(EMPTY_MATCHING_EXTRAS)).toEqual({
      age_range_opt_in: false, preferred_age_min: null, preferred_age_max: null,
      zodiac_sign_selected: null, zodiac_show_opt_in: false, zodiac_count_opt_in: false,
    });
    // Picking a sign alone turns nothing on.
    expect(matchingExtrasToProfileUpdates({ ...EMPTY_MATCHING_EXTRAS, zodiacSign: 'leo' })).toMatchObject({
      zodiac_show_opt_in: false, zodiac_count_opt_in: false,
    });
    expect(matchingExtrasFromProfile({})).toEqual(EMPTY_MATCHING_EXTRAS);
    expect(matchingExtrasFromProfile({ age_range_opt_in: null, zodiac_show_opt_in: 'true' })).toMatchObject({ ageRangeEnabled: false, zodiacShow: false });
  });

  it('roommate gender preference is ON only when explicitly stored true; OFF saves any + false', () => {
    expect(genderOptInFromStored('female_only', undefined).optedIn).toBe(false);
    expect(genderOptInFromStored('female_only', false).optedIn).toBe(false);
    expect(genderOptInFromStored('female_only', true).optedIn).toBe(true);
    expect(genderOptInSavedFields({ optedIn: false, preference: 'female_only' })).toEqual({ household_gender_preference: 'any', gender_filter_opt_in: false });
  });

  it('Pi chat learning starts unchecked on the consent gate and stays separate from the Terms box', () => {
    const s = read('screens/auth/ConsentGateScreen.tsx');
    expect(s).toContain("const [xaiChoice, setXaiChoice] = useState<XaiChoice>('none');");
    expect(s).toContain('const [agree, setAgree] = useState(false);');
    expect(s).toContain('testID="consent-terms"');
    expect(s).toContain('testID="consent-xai-allow"');
    expect(s).toContain('consent-xai-group');
    expect(s).toContain('This is separate from agreeing to the Terms.');
    // Continue depends only on the Terms box, never on the Pi box.
    expect(s).toContain('disabled={saving || !agree}');
    expect(s).not.toMatch(/disabled=\{[^}]*piLearning/);
    expect(CONSENT_COPY.piLabel).toMatch(/^Optional, and separate from agreeing to the Terms/);
    expect(CONSENT_COPY.piLabel).toMatch(/Leaving this unchecked keeps it off/);
    expect(CONSENT_COPY.piLabel).toMatch(/does not read chats today/);
    expect(TERMS_VERSION).toBe('2026-12-24');
  });

  it('skipping the native gender step leaves the opt-in OFF', () => {
    const s = read('screens/renter/onboarding/RoommateOnboardingScreen.tsx');
    expect(s).toContain("setGenderOptIn(false); setGenderPreference('any');");
    expect(s).toContain('const [genderOptIn, setGenderOptIn] = useState<boolean>(false);');
    expect(s).toContain('setMatchingExtras(EMPTY_MATCHING_EXTRAS); setStep');
  });

  it('settings toggles start OFF', () => {
    expect(read('components/LiveInHostGenderSettingsToggle.tsx')).toContain('const [on, setOn] = useState(false);');
    expect(read('components/PiLearningSettingsToggle.tsx')).toContain('const [on, setOn] = useState(false);');
    expect(read('components/RoommateGenderSettingsToggle.tsx')).toContain('useState<GenderOptInState>({ optedIn: false, preference: \'any\' })');
  });
});

describe('clearer optional copy', () => {
  it('roommate gender opt-in explains it is optional, separate from the Terms, matching-only, and where to change it', () => {
    const s = read('components/RoommateGenderOptIn.tsx');
    expect(s).toContain('Optional. Off unless you turn it on, and separate from accepting the Terms.');
    expect(s).toContain('It only affects roommate matching and filtering');
    expect(s).toContain('roommate cards still show the gender label another renter chose to share');
    expect(s).toContain('change it any time in Settings');
    expect(s).toContain('{GENDER_PREFERENCE_HELP}');
  });

  it('onboarding gender step is labelled optional on native and web', () => {
    expect(read('screens/renter/onboarding/RoommateOnboardingScreen.tsx')).toContain("'Optional: roommate gender preference'");
    expect(read('screens/web/WebRoommateOnboardingScreen.tsx')).toContain("'Optional: roommate gender preference'");
    expect(read('screens/renter/onboarding/RoommateOnboardingScreen.tsx')).toContain('change them later in Settings');
  });

  it('age range and zodiac copy says optional, off by default, roommate-only, hidden from hosts and AI, and where to change it', () => {
    const s = read('components/MatchingExtrasOptIn.tsx');
    expect(s).toContain('Optional, and off by default. Turn it on if you\'d like roommate matches closer to an age range you choose');
    expect(s).toContain('Only for roommate-to-roommate matching, never shown to hosts, never sent to our AI');
    expect(s).toContain('we never work it out from your birthday');
    expect(s).toContain('at most 2 compatibility points');
    expect(s).toContain('It never overrides dealbreakers');
    expect((s.match(/Change (it|zodiac) any time in Settings/g) || []).length).toBe(2);
  });

  it('live-in host gender copy keeps its scope and exclusions', () => {
    const s = read('components/LiveInHostGenderSettingsToggle.tsx');
    expect(s).toContain('not publicly assisted housing');
    expect(s).toContain('never applies to hosts who do not live in the unit, brokers, agents, companies, or whole-unit listings');
    expect(s).toContain('This is the only place to change it.');
  });

  it('Pi learning settings copy says optional, off unless turned on, separate from the Terms', () => {
    const s = read('components/PiLearningSettingsToggle.tsx');
    expect(s).toContain('Optional, and off unless you turn it on. Separate from accepting the Terms.');
    expect(s).toContain('Pi does not read chats today');
  });
});

describe('later-edit homes on web and native', () => {
  it('Pi learning, age range and zodiac can now be changed from the native Profile tab as well as web Settings', () => {
    const native = read('screens/shared/ProfileScreen.tsx');
    expect(native).toContain('<PiLearningSettingsToggle');
    expect(native).toContain('<MatchingExtrasSettingsCard />');
    expect(native).toContain('<RoommateGenderSettingsToggle />');
    expect(native).not.toContain('<LiveInHostGenderSettingsToggle />');
    const web = read('screens/web/WebSettingsScreen.tsx');
    expect(web).toContain('<PiLearningSettingsToggle');
    expect(web).toContain('<MatchingExtrasSettingsCard />');
  });

  it('the settings card is renter-only, saves only the six age/zodiac columns, and adds no live-in host switch elsewhere', () => {
    const s = read('components/MatchingExtrasSettingsCard.tsx');
    expect(s).toContain("role === 'renter'");
    expect(s).toContain('matchingExtrasToProfileUpdates(value)');
    expect(s).toContain('EMPTY_MATCHING_EXTRAS');
    expect(s).not.toContain('live_in_host_gender_opt_in');
    expect(s).not.toContain('pi_chat_learning');
  });

  it('the live-in host switch still lives only in Settings / native Profile', () => {
    for (const f of ['screens/web/host/WebHostBrowseRentersScreen.tsx', 'screens/web/WebCreateListingScreen.tsx', 'screens/host/CreateEditListingScreen.tsx']) {
      expect(read(f), f).not.toContain('LiveInHostGenderSettingsToggle');
    }
  });
});

describe('privacy and fair-housing invariants unchanged', () => {
  it('GENDER_PRIVACY_LINE label behavior text is intact', () => {
    expect(GENDER_PRIVACY_LINE).toContain('We use it for roommate matching, including roommate gender preferences');
    expect(GENDER_PRIVACY_LINE).toContain('We do not use it for any other listings, and we do not send it to analytics, advertising partners or AI services.');
  });

  it('host-facing renter payloads still hide age, birthday, occupation, what_i_do and zodiac', () => {
    for (const k of ['age', 'occupation', 'what_i_do', 'zodiac_sign']) expect(HOST_HIDDEN_RENTER_COLUMNS as readonly string[]).toContain(k);
    for (const k of ['zodiac_sign_selected', 'zodiac_show_opt_in', 'zodiac_count_opt_in']) expect(HOST_HIDDEN_RENTER_PROFILE_COLUMNS as readonly string[]).toContain(k);
  });

  it('privacy provider text keeps the xAI (Grok) wording from the xAI port, with no Anthropic/Claude regression', () => {
    for (const f of ['screens/web/WebPrivacyPolicyScreen.tsx', 'screens/shared/PrivacyPolicyScreen.tsx']) {
      expect(read(f), f).toContain('xAI (Grok');
      expect(read(f), f).not.toMatch(/\b(Anthropic|Claude)\b/);
    }
  });
});
