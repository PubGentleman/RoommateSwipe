/**
 * First-time renter profile wizard (web), Phase 0 fixes and Phase 1/2 wiring (Errol, Dec 2 2026; onboarding-redesign-proposal-1202.md).
 */
import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import fs from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1', role: 'renter', profileData: {} }, updateUser: () => {} }) }));

// RootNavigator renders this gate outside any screen, so, exactly like React Navigation, both hooks throw here.
// (The real package cannot be loaded by the node test runner; these are its two error messages.)
vi.mock('@react-navigation/native', () => ({
  createNavigationContainerRef: () => ({ current: null, isReady: () => false, navigate: () => {}, getCurrentRoute: () => undefined }),
  useRoute: () => { throw new Error("Couldn't find a route object. Is your component inside a screen in a navigator?"); },
  useNavigation: () => { throw new Error("Couldn't find a navigation object. Is your component inside NavigationContainer?"); },
}));

vi.mock('../components/WebBrandLogo', () => ({ WebBrandLogo: () => null }));
vi.mock('../components/host/HostChrome', () => ({ useHostMobileShell: () => ({ active: false, openDrawer: () => {} }), HostTopBar: () => null }));
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
vi.mock('../components/RhomeLogo', () => ({ RhomeLogo: () => null }));
vi.mock('expo-image', () => ({ Image: () => null }));
vi.mock('../contexts/NotificationContext', () => ({ useNotificationContext: () => ({ unreadCount: 0 }) }));
vi.mock('@expo/vector-icons', () => import('./mocks/vectorIcons'));

import {
  WIZARD_STEPS, PAYOFF_INDEX, EMPTY_DRAFT, MAX_AREAS, BIO_MIN_CHARS, BIO_MAX_CHARS, NYC_AREA_OPTIONS,
  canContinue, continueHint, requiredProgress, resumeIndex, milestoneAfter, toggleArea, sanitizeAreas, applyBioStarter, transitSavePlan, hasTransitAnswers,
  previewFirstName, parseAreaCounts, payoffLines, boostRouteFor, profileCompleteness, shouldUseFirstProfileWizard,
  ONBOARDING_AREA_COUNTS_ENABLED, type WizardDraft,
} from '../utils/firstProfileWizard';
import { FirstProfileWizardView, type FirstProfileWizardViewProps } from '../screens/web/firstProfile/FirstProfileWizardView';
import { GENDER_FIELD, GENDER_PREFERENCE_HELP, GENDER_PREFERENCE_CONFIRM } from '../constants/genderFieldCopy';
import { intentUpdatesForWebPath } from '../utils/renterIntent';
import { navigateWhenReady } from '../utils/navigateWhenReady';
import { STARTER_PROFILE_BASE } from '../lib/starterProfile';

const root = path.resolve(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const decode = (s: string) => s.replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&');

const AREA = NYC_AREA_OPTIONS[0].label;
const FULL: WizardDraft = { photos: ['https://x.test/a.jpg', 'https://x.test/b.jpg'], fullName: 'Jane Doe', firstName: 'Jane', lastName: 'Doe', gender: undefined, bio: 'x'.repeat(BIO_MIN_CHARS), areas: [AREA], trains: [] };
const Img = (props: any) => React.createElement('img', { src: props?.source?.uri, alt: '' });
const noop = () => {};
const commuteStub: any = {
  text: '', setText: noop, resolved: null, maxCommute: null, setMaxCommute: noop,
  maxWalk: null, setMaxWalk: noop, loaded: true, saveCommute: async () => null,
};
const view = (over: Partial<FirstProfileWizardViewProps> = {}) => decode(renderToStaticMarkup(
  <FirstProfileWizardView index={0} draft={EMPTY_DRAFT} onChange={noop} onNext={noop} onBack={noop} onSkip={noop}
    saving={false} error={null} milestone={null}
    photo={{ uploading: false, onPick: noop, onRemove: noop, googlePhoto: null, onUseGoogle: noop }}
    payoff={{ ...payoffLines(null, []), onExplore: noop, onBoost: noop, finishing: null, boostLabel: 'Improve my matches' }}
    transit={{ lines: (over.draft || EMPTY_DRAFT).trains || [], onLines: noop, draft: commuteStub }}
    Img={Img} width={1200} {...over} />,
));
const stepIdx = (id: string) => WIZARD_STEPS.findIndex((s) => s.id === id);

describe('step list (no birthday, no age/zodiac, no gender preference, no new fields)', () => {
  it('is the approved questions in order, with optional transit last', () => expect(WIZARD_STEPS.map((s) => s.id)).toEqual(['photo', 'name', 'gender', 'bio', 'areas', 'transit']));
  it('only gender and transit are optional', () => expect(WIZARD_STEPS.filter((s) => !s.required).map((s) => s.id)).toEqual(['gender', 'bio', 'transit']));
  it('never asks for birthday, zodiac, age range or a gender preference', () => {
    const src = strip(read('utils/firstProfileWizard.ts') + read('screens/web/firstProfile/FirstProfileWizardView.tsx') + read('screens/web/WebFirstProfileWizardScreen.tsx'));
    expect(src).not.toMatch(/birthday|zodiac|age_range|MatchingExtras|household_gender_preference|gateGenderPreferenceChange/i);
  });
  it('writes only existing columns', () => {
    const src = strip(read('screens/web/WebFirstProfileWizardScreen.tsx'));
    const keys = [...new Set([...src.matchAll(/update(?:User|Profile)\(user\.id, \{([^}]*)\}/g)].flatMap((m) => [...m[1].matchAll(/([a-z_]+):/g)].map((k) => k[1])))].sort();
    // first_name / last_name are existing users columns (drafts 07/16, applied); the full-name column stays filled as "First Last".
    // avatar_url is no longer written here: updateProfile keeps it in sync with photos[0] (Dec 14 2026).
    expect(keys).toEqual(['bio', 'city', 'first_name', 'full_name', 'gender', 'last_name', 'photos', 'preferred_neighborhoods', 'preferred_trains']);
  });
});

describe('Continue rules', () => {
  it('photo: at least TWO photos', () => {
    expect(canContinue('photo', EMPTY_DRAFT)).toBe(false);
    expect(canContinue('photo', { ...EMPTY_DRAFT, photos: ['a'] })).toBe(false);
    expect(canContinue('photo', { ...EMPTY_DRAFT, photos: ['a', 'b'] })).toBe(true);
    expect(continueHint('photo', EMPTY_DRAFT)).toBe('Add at least 2 clear photos of yourself.');
  });
  it('name: first AND last required (separate boxes, Errol Dec 7 2026)', () => {
    expect(canContinue('name', { ...EMPTY_DRAFT, fullName: 'Jane Doe' })).toBe(false); // a stored full name alone does not count
    expect(canContinue('name', { ...EMPTY_DRAFT, firstName: 'Jane', lastName: '  ' })).toBe(false);
    expect(canContinue('name', { ...EMPTY_DRAFT, firstName: ' ', lastName: 'Doe' })).toBe(false);
    expect(continueHint('name', { ...EMPTY_DRAFT, firstName: 'Jane' })).toBe('Enter your last name to continue.');
    expect(continueHint('name', { ...EMPTY_DRAFT, lastName: 'Doe' })).toBe('Enter your first name to continue.');
    expect(continueHint('name', EMPTY_DRAFT)).toBe('Enter your first and last name to continue.');
    expect(canContinue('name', FULL)).toBe(true);
  });
  it('gender NEVER blocks Continue (skipped, any value)', () => {
    for (const g of [undefined, 'woman', 'man', 'prefer_not_to_say'] as const) expect(canContinue('gender', { ...EMPTY_DRAFT, gender: g })).toBe(true);
    expect(continueHint('gender', EMPTY_DRAFT)).toBeNull();
  });
  it('bio: optional on the photos step', () => {
    expect(canContinue('bio', { ...EMPTY_DRAFT, bio: ' '.repeat(30) + 'x'.repeat(19) })).toBe(true);
    expect(continueHint('bio', { ...EMPTY_DRAFT, bio: 'x'.repeat(19) })).toBeNull();
    expect(canContinue('bio', FULL)).toBe(true);
  });
  it('areas: at least one NYC neighborhood', () => { expect(canContinue('areas', EMPTY_DRAFT)).toBe(false); expect(canContinue('areas', FULL)).toBe(true); });
});

describe('progress, resume and milestones', () => {
  it('real progress counts required answers only (gender never moves it)', () => {
    expect(requiredProgress(EMPTY_DRAFT)).toEqual({ done: 0, total: 3, pct: 0 });
    expect(requiredProgress(FULL)).toEqual({ done: 3, total: 3, pct: 100 });
    expect(requiredProgress({ ...FULL, gender: 'woman' })).toEqual(requiredProgress(FULL));
  });
  it('resumes on the first unanswered must-have, payoff when done', () => {
    expect(resumeIndex(EMPTY_DRAFT)).toBe(0);
    expect(resumeIndex({ ...FULL, bio: '' })).toBe(stepIdx('transit'));
    expect(resumeIndex(FULL)).toBe(stepIdx('transit')); // required done, transit not yet answered
    expect(resumeIndex({ ...FULL, trains: ['L'] })).toBe(PAYOFF_INDEX);
    expect(resumeIndex(FULL, { hasCommute: true })).toBe(PAYOFF_INDEX);
  });
  it('milestones are never untrue', () => {
    expect(milestoneAfter('photo', { ...EMPTY_DRAFT, photos: ['a', 'b'] })).toMatch(/face/);
    expect(milestoneAfter('areas', FULL)).toBe('Your profile is ready.');
    expect(milestoneAfter('name', EMPTY_DRAFT)).toBeNull();
  });
});

describe('neighborhoods (NYC beta)', () => {
  it('five boroughs only, no New Jersey', () => {
    expect(NYC_AREA_OPTIONS.length).toBeGreaterThan(10);
    expect(NYC_AREA_OPTIONS.some((n) => n.borough === 'NJ')).toBe(false);
  });
  it('toggles, caps at 5, ignores unknown labels', () => {
    let a: string[] = [];
    for (const n of NYC_AREA_OPTIONS.slice(0, MAX_AREAS + 2)) a = toggleArea(a, n.label);
    expect(a).toHaveLength(MAX_AREAS);
    expect(toggleArea(a, a[0])).toHaveLength(MAX_AREAS - 1);
    expect(toggleArea([], 'Not A Place')).toEqual([]);
  });
  it('sanitizes legacy free text', () => expect(sanitizeAreas([AREA, AREA, 'somewhere', 3, null])).toEqual([AREA]));
});

describe('helpers', () => {
  it('bio starters append and cap', () => {
    expect(applyBioStarter('', 'Hi.')).toBe('Hi.');
    expect(applyBioStarter('Me.', 'Hi.')).toBe('Me. Hi.');
    expect(applyBioStarter('x'.repeat(BIO_MAX_CHARS), 'Hi.')).toHaveLength(BIO_MAX_CHARS);
  });
  it('preview shows first name only', () => { expect(previewFirstName('  Jane  Marie Doe ')).toBe('Jane'); expect(previewFirstName('')).toBe(''); });
  it('only renters at onboarding step "profile" get the wizard', () => {
    expect(shouldUseFirstProfileWizard({ role: 'renter', onboardingStep: 'profile' })).toBe(true);
    for (const u of [{ role: 'renter', onboardingStep: 'complete' }, { role: 'host', onboardingStep: 'profile' }, null]) expect(shouldUseFirstProfileWizard(u as any)).toBe(false);
  });
  it('boost route follows the chosen path', () => {
    expect(boostRouteFor('with_roommates')).toBe('WebRoommateOnboarding');
    expect(boostRouteFor('have_group')).toBe('WebMyGroup');
    expect(boostRouteFor('solo')).toBe('WebPlaceSeekerOnboarding');
    expect(boostRouteFor('entire_apartment')).toBe('WebPlaceSeekerOnboarding');
    expect(boostRouteFor(null)).toBe('WebRoommateOnboarding');
  });
});

describe('payoff (honest, anonymous, bucketed)', () => {
  it('ships with server counts OFF (draft 68 unapplied)', () => expect(ONBOARDING_AREA_COUNTS_ENABLED).toBe(false));
  it('no counts -> static message, no invented number', () => {
    const p = payoffLines(null, [AREA]);
    expect(p.detail).not.toMatch(/\d/);
    expect(p.detail).toContain(AREA);
  });
  it('small buckets are never shown', () => expect(payoffLines({ renters: 'few', listings: 'none' }, [AREA]).detail).not.toMatch(/\d/));
  it('large buckets read as ranges', () => expect(payoffLines({ renters: '25+', listings: '10+' }, [AREA, AREA]).detail).toBe('25+ renters looking in your neighborhoods and 10+ active listings in your neighborhoods.'));
  it('parser rejects anything that is not a bucket', () => {
    expect(parseAreaCounts([{ renters_bucket: '10+', listings_bucket: 'few' }])).toEqual({ renters: '10+', listings: 'few' });
    expect(parseAreaCounts({ renters_bucket: 7, listings_bucket: 'few' })).toBeNull();
    expect(parseAreaCounts(null)).toBeNull();
  });
  it('payoff copy has no fees, no paid-renter claims and no match promises', () => {
    const html = view({ index: PAYOFF_INDEX, draft: FULL });
    expect(html).toMatch(/You're all set/);
    expect(html).not.toMatch(/placement fee|broker fee|\$|matches waiting|guaranteed/i);
  });
});

describe('rendered wizard', () => {
  it('photo step: upload tile, Continue disabled and the hint', () => {
    const html = view();
    expect(html).toContain('Add your photos');
    expect(html).toContain('Upload a photo');
    expect(html).toContain('Add at least 2 clear photos of yourself.');
    expect(html).toMatch(/data-testid="wizard-continue"[^>]*aria-disabled="true"|aria-disabled="true"[^>]*data-testid="wizard-continue"/);
    expect(html).toContain('LIVE PREVIEW');
  });
  it('offers the Google photo when there is one', () => {
    const html = view({ photo: { uploading: false, onPick: noop, onRemove: noop, googlePhoto: 'https://lh3.test/p.jpg', onUseGoogle: noop } });
    expect(html).toContain('Use my Google photo');
  });
  it("gender step uses Legal's exact label and help, three options, Skip and no Continue while skipped", () => {
    const html = view({ index: stepIdx('gender'), draft: FULL });
    expect(html).toContain(GENDER_FIELD.label);
    expect(html).toContain(GENDER_FIELD.help);
    for (const o of GENDER_FIELD.options) expect(html).toContain(`>${o.label}<`);
    expect(html).toContain('data-testid="wizard-skip"');
    expect(html).not.toContain('data-testid="wizard-continue"');
    expect(html).toContain('optional');
  });
  it('gender chosen: Continue enabled, tap-again-to-clear note', () => {
    const html = view({ index: stepIdx('gender'), draft: { ...FULL, gender: 'woman' } });
    expect(html).toContain('data-testid="wizard-continue"');
    expect(html).not.toMatch(/data-testid="wizard-continue"[^>]*aria-disabled="true"/);
    expect(html).toContain('Tap your choice again to clear it.');
  });
  it('gender is not shown on the preview card', () => {
    const html = view({ index: stepIdx('bio'), draft: { ...FULL, gender: 'woman' } });
    const card = html.slice(html.indexOf('data-testid="profile-preview-card"'));
    expect(card).not.toMatch(/Female|Male|woman/);
  });
  it('preview fills in as they answer', () => {
    const html = view({ index: stepIdx('areas'), draft: { ...FULL, bio: 'I keep the kitchen spotless and love movies.' } });
    expect(html).toContain('>Jane<');
    expect(html).toContain(AREA);
    expect(html).toContain('I keep the kitchen spotless');
  });
  it('photos step includes the optional short bio', () => {
    const html = view({ index: stepIdx('photo'), draft: { ...FULL, bio: 'short' } });
    expect(html).toContain('Short bio (optional)');
  });
  it('areas step groups by borough and shows the count', () => {
    const html = view({ index: stepIdx('areas'), draft: FULL });
    expect(html).toContain('MANHATTAN');
    expect(html).toContain(`1/${MAX_AREAS} picked`);
  });
  it('progress shows real must-haves', () => expect(view({ index: 1, draft: { ...EMPTY_DRAFT, photos: ['a'] } })).toContain('Step 2 of 6'));
  it('errors are shown inline, not as a pop-up', () => expect(view({ error: "Couldn't save: offline" })).toContain("Couldn't save: offline"));
  it('narrow screens put a compact preview above the question', () => {
    const html = view({ width: 400 });
    expect(html.indexOf('profile-preview-card')).toBeLessThan(html.indexOf('Add your photos'));
    expect(html).not.toContain('LIVE PREVIEW');
  });
});

describe('wiring', () => {
  it('web ProfileQuestionnaireScreen routes a first-time renter to the wizard', () => {
    const src = read('screens/shared/ProfileQuestionnaireScreen.tsx');
    expect(src).toMatch(/shouldUseFirstProfileWizard\(user\) \? <WebFirstProfileWizardScreen \/> : <WebProfileQuestionnaireScreen \/>/);
  });
  it('every Continue saves that answer (save-and-resume) and Finish completes onboarding', () => {
    const src = strip(read('screens/web/WebFirstProfileWizardScreen.tsx'));
    expect(src).toMatch(/await saveStep\(step\.id, d\)/);
    expect(src).toMatch(/completeOnboardingStep\(nextStepAfterProfile\(user\)\)/);
    expect(src).toMatch(/setIndex\(resumeIndex\(loaded\)\)/);
  });
  it('the area-count RPC is only called behind the flag', () => {
    expect(read('screens/web/WebFirstProfileWizardScreen.tsx')).toMatch(/!ONBOARDING_AREA_COUNTS_ENABLED/);
  });
  it('boost tours keep the one-time gender-preference confirm and Legal help unchanged', () => {
    const src = read('screens/web/WebRoommateOnboardingScreen.tsx');
    // Dec 24 2026: the boost tour renders the shared opt-in toggle, which keeps the one-time confirm and Legal help.
    expect(src).toMatch(/<RoommateGenderOptIn/);
    const shared = read('components/RoommateGenderOptIn.tsx');
    expect(shared).toMatch(/gateGenderPreferenceChange\(/);
    expect(shared).toMatch(/ask\(\{ \.\.\.GENDER_PREFERENCE_CONFIRM \}\)/);
    expect(shared).toMatch(/GENDER_PREFERENCE_HELP/);
    expect(GENDER_PREFERENCE_CONFIRM.message).toBe(GENDER_PREFERENCE_HELP);
    expect(src).not.toMatch(/women_and_nonbinary/);
  });
  it('navigateWhenReady waits for the route, then navigates once', async () => {
    let names: string[] = []; const calls: string[] = [];
    const ref = { isReady: () => true, getRootState: () => ({ routeNames: names }), navigate: (n: string) => calls.push(n) };
    setTimeout(() => { names = ['WebRoommateOnboarding']; }, 30);
    expect(await navigateWhenReady(ref, 'WebRoommateOnboarding', { intervalMs: 10, timeoutMs: 1000 })).toBe(true);
    expect(calls).toEqual(['WebRoommateOnboarding']);
    expect(await navigateWhenReady({ ...ref, getRootState: () => ({ routeNames: [] }) }, 'X', { intervalMs: 5, timeoutMs: 20 })).toBe(false);
  });
});

describe('Phase 0 fixes', () => {
  it('native questionnaire: gender no longer greys out Continue; birthday still required', () => {
    const src = read('screens/shared/ProfileQuestionnaireScreen.tsx');
    const line = src.split('\n').find((l) => l.includes("case 'basicInfo': return"))!;
    expect(line).not.toMatch(/gender/);
    expect(line).toMatch(/birthday\.trim\(\)\.length > 0/);
  });
  it('one photo is enough to save (was 3, which dropped 1-2 uploads)', () => {
    expect(read('services/profileService.ts')).toMatch(/updates\.photos\.length < MIN_PROFILE_PHOTOS/);
    expect(read('services/profileService.ts')).not.toMatch(/length < 3/);
    expect(read('hooks/useProfileMedia.ts')).not.toMatch(/next\.length >= 3/);
    expect(strip(read('screens/web/WebProfileQuestionnaireScreen.tsx'))).not.toMatch(/photos\.length >= 3/);
  });
  it('starter profile no longer writes cleanliness/noise 3s the user never chose', () => {
    expect(STARTER_PROFILE_BASE).not.toHaveProperty('cleanliness');
    expect(STARTER_PROFILE_BASE).not.toHaveProperty('noise_tolerance');
    expect(read('contexts/AuthContext.tsx')).not.toMatch(/cleanliness: 3/);
  });
  it('Edit profile hides age/zodiac during onboarding and does not re-ask a birthday on file', () => {
    const src = read('screens/web/WebProfileQuestionnaireScreen.tsx');
    expect(src).toMatch(/MATCHING_FLAGS\.ageZodiacOptIn && !onboarding/);
    expect(src).toMatch(/birthdayOnFile/);
    expect(src).not.toMatch(/Birthday \(YYYY-MM-DD\)/);
  });
  it('"What are you looking for?" has no skip; "I\'m not sure yet" is a saved choice with existing values', () => {
    expect(read('screens/web/WebWhatAreYouLookingForScreen.tsx')).not.toMatch(/Maybe later/);
    expect(intentUpdatesForWebPath('not_sure')).toEqual({ apartment_search_type: 'with_roommates', listing_type_preference: 'any' });
  });
  it('real completeness for Edit profile (gender and birthday are not items)', () => {
    const empty = profileCompleteness({ photos: [], fullName: '', bio: '', city: '', cleanliness: null, noise: null, sleepSchedule: '', interests: [], guests: '', smoking: '', pets: '' });
    expect(empty.pct).toBe(0);
    expect(empty.missing.join(' ')).not.toMatch(/gender|birthday/i);
  });
});

describe('optional transit step (train lines and commute)', () => {
  it('never blocks Continue and is not a must-have', () => {
    expect(canContinue('transit', EMPTY_DRAFT)).toBe(true);
    expect(continueHint('transit', EMPTY_DRAFT)).toBeNull();
    expect(requiredProgress(FULL)).toEqual({ done: 3, total: 3, pct: 100 });
    expect(requiredProgress({ ...FULL, trains: ['L'] })).toEqual(requiredProgress(FULL));
  });

  it('save writes preferred trains and asks for the private commute save; skip writes nothing', () => {
    const answered: WizardDraft = { ...FULL, trains: ['L', 'G'] };
    expect(transitSavePlan('save', answered)).toEqual({ trains: ['L', 'G'], saveCommute: true });
    expect(transitSavePlan('save', FULL)).toEqual({ trains: [], saveCommute: true });
    expect(transitSavePlan('skip', answered)).toEqual({ saveCommute: false });
    expect(transitSavePlan('skip', FULL).trains).toBeUndefined();
    expect(hasTransitAnswers(FULL)).toBe(false);
    expect(hasTransitAnswers({ ...FULL, trains: ['A'] })).toBe(true);
    expect(hasTransitAnswers(FULL, { hasCommute: true })).toBe(true);
  });

  it('renders train/commute inputs and an I am not sure yet skip, without changing the gender Skip', () => {
    const transit = view({ index: stepIdx('transit'), draft: FULL });
    expect(transit).toContain('data-testid="transit-step"');
    expect(transit).toContain('data-testid="wizard-skip-transit"');
    expect(transit).toContain("I'm not sure yet");
    expect(transit).toContain('Train lines you want to be near');
    expect(transit).toContain('Where do you work or study');
    expect(transit).toContain('Longest walk to a train');
    expect(transit).toContain('Longest commute you want');
    expect(transit).toContain('Private to you.');
    expect(transit).toContain('never sent to AI');
    const gender = view({ index: stepIdx('gender'), draft: FULL });
    expect(gender).toContain('data-testid="wizard-skip"');
    expect(gender).toContain('>Skip<');
    expect(gender).not.toContain("I'm not sure yet");
    expect(gender).not.toContain('data-testid="wizard-skip-transit"');
  });

  it('the screen save path uses the questionnaire commute helper; skip does not save', () => {
    const src = read('screens/web/WebFirstProfileWizardScreen.tsx');
    expect(src).toMatch(/useCommuteDraft/);
    expect(src).toMatch(/transitSavePlan\('save', d\)/);
    expect(src).toMatch(/updateProfile\(user\.id, \{ preferred_trains: plan\.trains \}\)/);
    expect(src).toMatch(/commute\.saveCommute\(\)/);
    expect(src).toMatch(/resetMyTransitCache\(\)/);
    expect(src).toMatch(/if \(step\?\.id === 'transit'\) \{ advance\(draft, \{ skipSave: true \}\)/);
    expect(src).toMatch(/if \(!opts\?\.skipSave\) await saveStep\(step\.id, d\)/);
    // Gender skip still clears the choice and saves (does not use skipSave).
    expect(src).toMatch(/const d = \{ \.\.\.draft, gender: undefined \}; setDraft\(d\); advance\(d\);/);
    // Work address stays on the private table, never an AI payload.
    expect(src).toMatch(/renter_commute_prefs \(draft 130\), never sent to AI/);
    expect(src).not.toMatch(/ai-ask|openai|anthropic|ai-assistant|match-chat/i);
  });
});
