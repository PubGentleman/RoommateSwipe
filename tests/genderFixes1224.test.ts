import d3Fs from 'fs';
import d3Path from 'path';
/** Dec 24 2026 gender fixes: opt-in toggles OFF by default, Non-binary, live-in host gate, host leaks, AI stripping. */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { GENDER_FIELD, genderDisplayLabel, isGenderFieldValue } from '../constants/genderFieldCopy';
import { normalizeSelfGender, normalizeGenderPreference, genderPreferenceAllows, applyOptInGenderPreference } from '../supabase/functions/_shared/matching/deck.ts';
import { withGenderOptIn } from '../utils/genderPreferenceOptIn';
import { genderOptInSavedFields, genderOptInFromStored } from '../components/RoommateGenderOptIn';
import {
  listingQualifiesForLiveInGender, hostGenderSettingsToggleAvailable, liveInHostGenderActive, applyHostGenderFilter, hostVisibleGenderLabel, isIndividualHostAccount,
} from '../utils/liveInHostGenderAccess';
import { hostLivesInAnswerMissing, hostLivesInFromChoice } from '../utils/hostLivesInAnswer';
import { USER_WITH_PROFILE_HOST_SAFE_SELECT } from '../lib/publicColumns';

const root = path.resolve(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');
const noComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

const individual = { role: 'host', hostType: 'individual' };
const liveInRoom = { id: 'l1', room_type: 'room', listing_type: 'room', host_lives_in: true, not_publicly_assisted_attested_at: '2026-12-01T00:00:00Z' };

describe('Non-binary', () => {
  it('is a self-gender option with label Non-binary', () => {
    expect(GENDER_FIELD.options.map((o) => o.label)).toContain('Nonbinary');
    expect(isGenderFieldValue('nonbinary')).toBe(true);
    expect(genderDisplayLabel('nonbinary')).toBe('Nonbinary');
    expect(genderDisplayLabel('Non-binary')).toBe('Nonbinary');
    expect(genderDisplayLabel('prefer_not_to_say')).toBeNull();
    expect(normalizeSelfGender('nonbinary')).toBe('nonbinary');
  });
  it('works as a roommate preference in the normalizer and the filter', () => {
    expect(normalizeGenderPreference('nonbinary_only')).toBe('nonbinary_only');
    expect(genderPreferenceAllows('nonbinary_only', 'woman', 'nonbinary')).toBe(true);
    expect(genderPreferenceAllows('nonbinary_only', 'woman', 'woman')).toBe(false);
    expect(genderPreferenceAllows('nonbinary_only', 'woman', undefined)).toBeNull();
    const res = applyOptInGenderPreference(
      { viewerPref: 'nonbinary_only', viewerOptedIn: true, viewerGender: 'woman' },
      [
        { item: 'nb', gender: 'nonbinary', pref: 'any', optedIn: false },
        { item: 'w', gender: 'woman', pref: 'any', optedIn: false },
        { item: 'blank', gender: undefined, pref: 'any', optedIn: false },
      ],
    );
    expect(res.kept).toEqual(['nb']);
  });
  it('saved nonbinary loads back on the gender screens', () => {
    for (const f of ['screens/web/WebFirstProfileWizardScreen.tsx', 'screens/web/WebProfileQuestionnaireScreen.tsx', 'screens/shared/ProfileQuestionnaireScreen.tsx']) {
      expect(read(f), f).toContain('isGenderFieldValue(g)');
    }
  });
});

describe('roommate gender opt-in toggle defaults OFF and never auto-enables', () => {
  it('stored state is ON only when the stored opt-in is explicitly true', () => {
    expect(genderOptInFromStored('female_only', false)).toEqual({ optedIn: false, preference: 'any' });
    expect(genderOptInFromStored('female_only', null)).toEqual({ optedIn: false, preference: 'any' });
    expect(genderOptInFromStored('female_only', undefined)).toEqual({ optedIn: false, preference: 'any' });
    expect(genderOptInFromStored('nonbinary_only', true)).toEqual({ optedIn: true, preference: 'nonbinary_only' });
  });
  it('OFF saves any + false; ON saves the explicit opt-in', () => {
    expect(genderOptInSavedFields({ optedIn: false, preference: 'female_only' })).toEqual({ household_gender_preference: 'any', gender_filter_opt_in: false });
    expect(genderOptInSavedFields({ optedIn: true, preference: 'nonbinary_only' })).toEqual({ household_gender_preference: 'nonbinary_only', gender_filter_opt_in: true });
    expect(withGenderOptIn({ household_gender_preference: 'nonbinary_only' }).gender_filter_opt_in).toBe(true);
    expect(withGenderOptIn({ household_gender_preference: 'female_only', gender_filter_opt_in: false }).gender_filter_opt_in).toBe(false);
  });
  it('every preference screen starts the toggle OFF and renders the shared toggle', () => {
    for (const f of ['screens/shared/ProfileQuestionnaireScreen.tsx', 'screens/renter/PiAutoMatchSettingsScreen.tsx', 'screens/renter/onboarding/RoommateOnboardingScreen.tsx',
      'screens/web/WebRoommateOnboardingScreen.tsx', 'screens/web/WebPiAutoMatchSettingsScreen.tsx', 'components/RoommateGenderSettingsToggle.tsx']) {
      const src = read(f);
      expect(src, f).toContain('<RoommateGenderOptIn');
      expect(src, f).not.toMatch(/setGenderOptIn\(true\)/);
    }
    for (const f of ['screens/renter/PiAutoMatchSettingsScreen.tsx', 'screens/renter/onboarding/RoommateOnboardingScreen.tsx', 'screens/web/WebRoommateOnboardingScreen.tsx', 'screens/web/WebPiAutoMatchSettingsScreen.tsx']) {
      expect(read(f), f).toMatch(/const \[genderOptIn, setGenderOptIn\] = useState<boolean>\(false\)/);
    }
    expect(read('screens/shared/ProfileQuestionnaireScreen.tsx')).toContain('useState<boolean>((user as any)?.gender_filter_opt_in === true)');
  });
  it('a viewer who left it OFF is still hidden from someone else who opted in only by that other person\'s rule (mutual rule unchanged)', () => {
    const res = applyOptInGenderPreference(
      { viewerPref: 'any', viewerOptedIn: false, viewerGender: 'man' },
      [
        { item: 'wants-women', gender: 'woman', pref: 'female_only', optedIn: true },
        { item: 'no-pref', gender: 'woman', pref: 'any', optedIn: false },
      ],
    );
    expect(res.kept).toEqual(['no-pref']);
  });
});

describe('live-in host gender gate', () => {
  it('qualifies only an individual host + live-in + room/shared room + attested listing', () => {
    expect(listingQualifiesForLiveInGender(liveInRoom, individual)).toBe(true);
    expect(listingQualifiesForLiveInGender({ ...liveInRoom, room_type: 'shared_room' }, individual)).toBe(true);
    expect(listingQualifiesForLiveInGender({ ...liveInRoom, host_lives_in: false }, individual)).toBe(false);
    expect(listingQualifiesForLiveInGender({ ...liveInRoom, host_lives_in: null }, individual)).toBe(false);
    expect(listingQualifiesForLiveInGender({ ...liveInRoom, not_publicly_assisted_attested_at: null }, individual)).toBe(false);
    expect(listingQualifiesForLiveInGender({ ...liveInRoom, room_type: 'entire', listing_type: 'entire_apartment' }, individual)).toBe(false);
    expect(listingQualifiesForLiveInGender({ ...liveInRoom, listing_type: 'entire_apartment' }, individual)).toBe(false);
  });
  it('(a) agent / broker / company / renter accounts never qualify and never get the Settings toggle', () => {
    for (const v of [{ role: 'host', hostType: 'agent' }, { role: 'host', hostType: 'company' }, { role: 'host', host_type: 'broker' }, { role: 'renter' }]) {
      expect(isIndividualHostAccount(v)).toBe(false);
      expect(listingQualifiesForLiveInGender(liveInRoom, v)).toBe(false);
      expect(hostGenderSettingsToggleAvailable(v, [liveInRoom])).toBe(false);
      expect(liveInHostGenderActive({ viewer: v, settingsOptIn: true, selectedListing: liveInRoom })).toBe(false);
    }
  });
  it('Settings toggle is offered only with at least one qualifying listing', () => {
    expect(hostGenderSettingsToggleAvailable(individual, [liveInRoom])).toBe(true);
    expect(hostGenderSettingsToggleAvailable(individual, [{ ...liveInRoom, host_lives_in: false }])).toBe(false);
    expect(hostGenderSettingsToggleAvailable(individual, [])).toBe(false);
  });
  it('(b) toggle OFF => not active; (c) toggle ON + qualifying selected listing => active; switching to a non-qualifying listing => inactive', () => {
    expect(liveInHostGenderActive({ viewer: individual, settingsOptIn: false, selectedListing: liveInRoom })).toBe(false);
    expect(liveInHostGenderActive({ viewer: individual, settingsOptIn: undefined, selectedListing: liveInRoom })).toBe(false);
    expect(liveInHostGenderActive({ viewer: individual, settingsOptIn: true, selectedListing: liveInRoom })).toBe(true);
    expect(liveInHostGenderActive({ viewer: individual, settingsOptIn: true, selectedListing: { ...liveInRoom, room_type: 'entire', listing_type: 'entire_apartment' } })).toBe(false);
    expect(liveInHostGenderActive({ viewer: individual, settingsOptIn: true, selectedListing: null })).toBe(false);
  });
  it('(c) filter chips: Female / Male / Non-binary keep matches; blank and Prefer not to say are skipped; inactive ignores the filter', () => {
    const rows = [
      { id: 'f', genderLabel: hostVisibleGenderLabel('woman') },
      { id: 'm', genderLabel: hostVisibleGenderLabel('man') },
      { id: 'n', genderLabel: hostVisibleGenderLabel('nonbinary') },
      { id: 'p', genderLabel: hostVisibleGenderLabel('prefer_not_to_say') },
      { id: 'b', genderLabel: hostVisibleGenderLabel(null) },
    ];
    expect(applyHostGenderFilter(rows, 'woman', true).map((r) => r.id)).toEqual(['f']);
    expect(applyHostGenderFilter(rows, 'man', true).map((r) => r.id)).toEqual(['m']);
    expect(applyHostGenderFilter(rows, 'nonbinary', true).map((r) => r.id)).toEqual(['n']);
    expect(applyHostGenderFilter(rows, 'any', true)).toHaveLength(5);
    expect(applyHostGenderFilter(rows, 'woman', false)).toHaveLength(5);
  });
  it('the host gender switch is removed from Settings and every host screen', () => {
    expect(read('screens/web/WebSettingsScreen.tsx')).not.toContain('<LiveInHostGenderSettingsToggle');
    expect(read('screens/shared/ProfileScreen.tsx')).not.toContain('<LiveInHostGenderSettingsToggle');
    for (const f of ['screens/web/host/WebHostBrowseRentersScreen.tsx', 'screens/web/WebRenterProfileDetailScreen.tsx', 'screens/web/WebCreateListingScreen.tsx', 'screens/host/CreateEditListingScreen.tsx', 'components/LiveInHostAboutYou.tsx']) {
      expect(read(f), f).not.toContain('LiveInHostGenderSettingsToggle');
      expect(read(f), f).not.toContain('saveMyLiveInHostGenderOptIn');
    }
    expect(read('components/LiveInHostGenderSettingsToggle.tsx')).toContain('useState(false)');
  });
  it("D3 host deck only displays server-gated gender and never filters or scores it", () => {
    const file = (f: string) => d3Fs.readFileSync(d3Path.join(__dirname, '..', f), 'utf8');
    expect(file('screens/web/host/WebHostBrowseRentersScreen.tsx')).toContain('<HostRoommatesDeckD3');
    const groups = file('components/host/HostGroupsDeckD3.tsx');
    const gated = groups.match(/<HostGroupGenderList\b[^>]*\/>/g) ?? [];
    expect(gated.length).toBeGreaterThan(0);
    for (const tag of gated) expect(tag).toContain('liveInGate');
    expect(groups.replace(/<HostGroupGenderList\b[^>]*\/>/g, '')
      .replace(/import \{ HostGroupGenderList \} from '[^']+';/, '')
      .replace(/\bgenderListing(?:For)?\b/g, '').replace(/\bgender=/g, '')
      .split('\n').filter((l) => !l.trim().startsWith('//')).join('\n')).not.toMatch(/gender/i);
    expect(file('components/host/HostRoommatesDeckD3.tsx')).not.toMatch(/users\.gender|u\.gender|genderDisplayLabel/);
  });
});

describe('(d) host screens never query or show age / occupation / gender by default', () => {
  it('host-safe select drops gender, age, occupation, what_i_do and zodiac_sign', () => {
    for (const c of ['gender', 'age', 'occupation', 'what_i_do', 'zodiac_sign']) {
      expect(USER_WITH_PROFILE_HOST_SAFE_SELECT.split(', profile:')[0].split(', ')).not.toContain(c);
    }
  });
  it('WebHostBrowseRentersScreen uses the host-safe select and shows no age or occupation', () => {
    expect(read('screens/web/host/WebHostBrowseRentersScreen.tsx')).toContain('<HostRoommatesDeckD3');
    const src = noComments(read('components/host/HostRoommatesDeckD3.tsx'));
    expect(src).toContain('.select(HOST_DECK_SELECT)');
    expect(src).toContain('buildHostSafeRenterCard(r)');
    const genderTags = src.match(/<HostRenterGender\b[\s\S]*?\/>/g) ?? [];
    expect(genderTags.length).toBeGreaterThan(0);
    for (const tag of genderTags) expect(tag).toContain('liveInGate');
    expect(src.replace(/<HostRenterGender\b[\s\S]*?\/>/g, '').replace(/\bgender=/g, '')).not.toMatch(/\b(age|birthday|occupation|zodiac_sign|gender)\b/);
    expect(src).not.toMatch(/\bu\.(gender|age|occupation|what_i_do|zodiac_sign)\b/);
    expect(src).not.toMatch(/\b(r|selected)\.(age|occupation)\b/);
    expect(src).not.toContain('genderDisplayLabel');
  });
  it('WebRenterProfileDetailScreen shows gender only from the gated RPC and strips sensitive fields for hosts', () => {
    const src = noComments(read('screens/web/WebRenterProfileDetailScreen.tsx'));
    expect(src).not.toContain('genderDisplayLabel');
    expect(src).toContain('<HostRenterGender renterId={user.id ?? userId}');
    expect(read('components/HostRenterGender.tsx')).toContain("rpc('get_visible_user_genders'");
    expect(src).toContain("'age', 'occupation', 'birthday', 'birthdate', 'zodiac_sign', 'what_i_do', 'gender'");
  });
  it('pi-host-matchmaker no longer selects gender', () => {
    const src = read('supabase/functions/pi-host-matchmaker/index.ts');
    expect(src).not.toMatch(/\.select\('[^']*\bgender\b[^']*'\)/);
  });
});

describe('listing form: required "Do you live here?" Yes/No with no default', () => {
  it('unanswered blocks only when the question applies', () => {
    expect(hostLivesInAnswerMissing({ asksQuestion: true, choice: '' })).toBe(true);
    expect(hostLivesInAnswerMissing({ asksQuestion: true, choice: null })).toBe(true);
    expect(hostLivesInAnswerMissing({ asksQuestion: true, choice: 'yes' })).toBe(false);
    expect(hostLivesInAnswerMissing({ asksQuestion: true, choice: 'no' })).toBe(false);
    expect(hostLivesInAnswerMissing({ asksQuestion: true, choice: false })).toBe(false);
    expect(hostLivesInAnswerMissing({ asksQuestion: false, choice: null })).toBe(false);
  });
  it('unanswered or No stores not live-in (false); existing listings stored false stay not live-in', () => {
    expect(hostLivesInFromChoice('')).toBe(false);
    expect(hostLivesInFromChoice('no')).toBe(false);
    expect(hostLivesInFromChoice('yes')).toBe(true);
    expect(listingQualifiesForLiveInGender({ ...liveInRoom, host_lives_in: false }, individual)).toBe(false);
  });
  it('web and native forms start unanswered and block saving until answered', () => {
    const web = read('screens/web/WebCreateListingScreen.tsx');
    expect(web).toContain("hostLivesIn: '', attested: false");
    expect(web).toContain('hostLivesInAnswerMissing(');
    expect(web).not.toContain("hostLivesIn: l.host_lives_in ? 'yes' : 'no'");
    const native = read('screens/host/CreateEditListingScreen.tsx');
    expect(native).toContain('useState<boolean | null>(null)');
    expect(native).toContain('hostLivesInAnswer === null');
    expect(native).toContain('HOST_LIVES_IN_REQUIRED_MESSAGE');
    expect(native).not.toContain('setHostLivesIn(!!prop.host_lives_in)');
  });
});

describe('(e) gender is stripped before every AI call', () => {
  const aiFiles = fs.readdirSync(path.join(root, 'supabase/functions')).filter((d) => fs.existsSync(path.join(root, 'supabase/functions', d, 'index.ts')));
  it('no AI prompt builder interpolates gender or the roommate preference', () => {
    const bad: string[] = [];
    for (const d of aiFiles) {
      const src = noComments(read(`supabase/functions/${d}/index.ts`));
      if (!/anthropic|openai|x\.ai|chat\/completions|\/v1\/messages|generateContent/i.test(src)) continue;
      // Lines that build prompt text (template strings / content) must not reference gender fields.
      for (const line of src.split('\n')) {
        // getGenderPoolKey builds an internal pool name (never prompt text).
        if (/^if \(p === 'same_gender'\) return `same_/.test(line.trim())) continue;
        if (/\$\{[^}]*\b(gender|household_gender_preference|gender_filter_opt_in)\b[^}]*\}/.test(line)) bad.push(`${d}: ${line.trim().slice(0, 120)}`);
      }
    }
    expect(bad).toEqual([]);
  });
});
