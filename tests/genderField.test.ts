import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { GENDER_FIELD, GENDER_TERMS_LINE, GENDER_PRIVACY_LINE, nextGenderValue } from '../constants/genderFieldCopy';
import { PRIVACY_FULL as GENDER_PRIVACY_LINE_FULL, PRIVACY_INTERIM as GENDER_PRIVACY_LINE_INTERIM } from './fixtures/genderPrivacyVariants';
import { webOnboardingProblem } from '../utils/onboardingGate';
import { fromDbRow, scoreMatch, rankDeck, normalizeSelfGender, applyOptInGenderPreference, PI_ALLOWED_FIELDS } from '../supabase/functions/_shared/matching/index.ts';

const read = (p: string) => fs.readFileSync(path.resolve(__dirname, '..', p), 'utf8');

describe('optional gender field: the field itself', () => {
  it('label, options and no default (Legal design rules 1)', () => {
    expect(GENDER_FIELD.label).toBe('Gender (optional)');
    expect(GENDER_FIELD.options.map((o) => o.label)).toEqual(['Female', 'Male', 'Prefer not to say']);
    expect(GENDER_FIELD.options.map((o) => o.value)).toEqual(['woman', 'man', 'prefer_not_to_say']);
    for (const o of GENDER_FIELD.options) expect(normalizeSelfGender(o.value)).toBe(o.value);
    for (const f of ['screens/shared/ProfileQuestionnaireScreen.tsx', 'screens/web/WebProfileQuestionnaireScreen.tsx']) {
      expect(read(f)).not.toMatch(/useState<[^>]*>\(\s*'(woman|man|female|male)'\)|setGender\('(woman|man|female|male|other)'\)/);
    }
    expect(read('screens/web/WebProfileQuestionnaireScreen.tsx')).toMatch(/useState\(''\)/);
  });

  it('editable and clearable: tapping the chosen option again skips; tapping another switches', () => {
    expect(nextGenderValue(undefined, 'man')).toBe('man');
    expect(nextGenderValue('man', 'man')).toBeUndefined();
    expect(nextGenderValue('man', 'woman')).toBe('woman');
    expect(nextGenderValue('', 'prefer_not_to_say')).toBe('prefer_not_to_say');
  });

  it('skipping never blocks anything: onboarding, native save, profile-completion', () => {
    expect(webOnboardingProblem({ fullName: 'Jane Doe', birthday: '1998-01-01', bio: 'x'.repeat(20) })).toBeNull();
    const native = read('screens/shared/ProfileQuestionnaireScreen.tsx');
    expect(native).not.toMatch(/Please select your gender|title: 'Required', message: 'Please select your gender'/);
    expect(native).not.toContain("'Gender *'");
    expect(native).toContain('GENDER_FIELD.label');
    expect(native).toMatch(/gender: \(gender \?\? null\) as any/);        // null clears; undefined would keep the old value
    expect(read('screens/web/WebProfileQuestionnaireScreen.tsx')).toMatch(/gender: normalizeSelfGender\(gender\) \|\| null/);
    // the completion meter no longer counts gender
    expect(read('components/ProfileCompletionCard.tsx')).not.toMatch(/key: 'gender'/);
    const completion = read('screens/shared/ProfileQuestionnaireScreen.tsx').split("case 'basicInfo':")[1].split("case 'budgetLocation'")[0];
    expect(completion).not.toMatch(/gender/);
  });
});

describe('optional gender field: private, never sent out', () => {
  it('other people\'s gender is not shown on the screens that used to show it', () => {
    expect(read('screens/shared/InterestedUsersScreen.tsx')).not.toMatch(/item\.gender/);
    expect(read('screens/host/AgentGroupsScreen.tsx')).not.toMatch(/requester as any\)\?\.gender/);
  });
  it('no AI prompt carries gender: allowlist excludes it and agent-pair-group no longer selects or prints it', () => {
    expect([...PI_ALLOWED_FIELDS as readonly string[]].some((f) => /gender/i.test(f))).toBe(false);
    const src = read('supabase/functions/agent-pair-group/index.ts');
    expect(src).not.toMatch(/Gender:|\bgender,\n|r\.gender/);
  });
  it('no analytics or ad code mentions gender', () => {
    for (const f of fs.readdirSync(path.resolve(__dirname, '..', 'lib')).filter((x) => /analytic|track|pixel|ads/i.test(x))) expect(read(`lib/${f}`)).not.toMatch(/gender/i);
  });
  it('Terms and Privacy carry the lines (web and native)', () => {
    expect(GENDER_TERMS_LINE).toMatch(/optional and self-reported/);
    expect(GENDER_TERMS_LINE).toMatch(/does not verify/);
    for (const t of [GENDER_PRIVACY_LINE_FULL, GENDER_PRIVACY_LINE_INTERIM]) {
      expect(t).toMatch(/optional and self-reported/);
      expect(t).toMatch(/not verify/);
      expect(t).toMatch(/not shown on your profile/);
    }
    expect(GENDER_PRIVACY_LINE_FULL).toMatch(/analytics, advertising partners or AI services/);
    expect(GENDER_PRIVACY_LINE_INTERIM).toMatch(/analytics or advertising partners\./);
    for (const f of ['screens/web/WebTermsOfServiceScreen.tsx', 'screens/shared/TermsOfServiceScreen.tsx']) expect(read(f)).toContain('GENDER_TERMS_LINE');
    for (const f of ['screens/web/WebPrivacyPolicyScreen.tsx', 'screens/shared/PrivacyPolicyScreen.tsx']) expect(read(f)).toContain('GENDER_PRIVACY_LINE');
  });
  it('no banned phrase in the new copy', () => {
    const all = JSON.stringify([GENDER_FIELD, GENDER_TERMS_LINE, GENDER_PRIVACY_LINE_FULL, GENDER_PRIVACY_LINE_INTERIM]).toLowerCase();
    for (const b of ['always free', 'free forever', 'never pay', 'for counsel', '[decision]']) expect(all).not.toContain(b);
  });
});

// Fairness: skipped vs declared. A person who skips must score, rank and be shown exactly like one who declares.
const profile = (id: string) => ({
  user_id: id, sleep_schedule: 'early', cleanliness: 'very_tidy', noise_tolerance: 2, guest_policy: 'rarely', smoking: 'no', pets: 'no_pets',
  budget_max: 2000, preferred_neighborhoods: ['Astoria'], move_in_date: '2027-01-15', work_hours: 'day', wfh_days: 2,
  personality_answers: { q1: 'quiet_night_in', q2: 'direct', q3: 'clean_as_you_go', q4: 'friendly', q5: 'flexible' },
});
const person = (id: string, gender?: string | null) => fromDbRow({ id, city: 'New York', ...(gender === undefined ? {} : { gender }) }, profile(id));
const STATES: Array<[string, string | null | undefined]> = [['skipped (never set)', undefined], ['skipped (null)', null], ['skipped (empty)', ''], ['prefer not to say', 'prefer_not_to_say'], ['female', 'woman'], ['male', 'man']];

describe('fairness: skipped vs declared gender', () => {
  it('as a candidate: the same score and the same deck rank in every state', () => {
    const viewer = person('viewer', 'woman');
    const cands = STATES.map(([, g], i) => person(`c${i}`, g));
    const scores = cands.map((c) => scoreMatch(viewer, c).score);
    expect(new Set(scores).size).toBe(1);
    const deck = rankDeck({ viewer, candidates: cands.map((p) => ({ item: p.id, profile: p })), signalCount: 50, seed: 's', epsilon: 0 });
    expect(deck).toHaveLength(STATES.length);                       // nobody is dropped
    expect(new Set(deck.map((d) => d.rank)).size).toBe(1);          // nobody is ranked lower
  });

  it('as a viewer: what you see does not depend on whether you declared a gender', () => {
    const cands = STATES.map(([, g], i) => person(`c${i}`, g));
    const seen = (viewerGender?: string | null) => rankDeck({ viewer: person('v', viewerGender), candidates: cands.map((p) => ({ item: p.id, profile: p })), signalCount: 50, seed: 's', epsilon: 0 }).map((d) => `${d.item}:${d.rank}`);
    const reference = seen('woman');
    for (const [, g] of STATES) expect(seen(g)).toEqual(reference);
  });

  it('with no household preference chosen, nobody is hidden for skipping (no opt-in = no filter)', () => {
    const candidates = STATES.map(([label, g]) => ({ item: label, gender: normalizeSelfGender(g), pref: 'any' as const, optedIn: false }));
    for (const viewerGender of [undefined, 'woman', 'man', 'prefer_not_to_say'] as const) {
      const res = applyOptInGenderPreference({ viewerPref: 'any', viewerOptedIn: false, viewerGender: normalizeSelfGender(viewerGender) }, candidates);
      expect(res.kept).toHaveLength(STATES.length);
      expect(res.hiddenUnknownGender).toBe(0);
    }
  });

  it('skipped and prefer-not-to-say are the same to the matching code (both "unknown", neither is invented)', () => {
    expect(normalizeSelfGender(undefined)).toBeUndefined();
    expect(normalizeSelfGender('')).toBeUndefined();
    expect(normalizeSelfGender(null)).toBeUndefined();
    expect(normalizeSelfGender('prefer_not_to_say')).toBe('prefer_not_to_say');
  });
});

describe('agent-pair-group AI prompt: no protected attributes (Elon, Dec 2 2026)', () => {
  const src = read('supabase/functions/agent-pair-group/index.ts');
  it('does not select or print age, occupation, gender or bio, and no longer asks for age proximity', () => {
    expect(src).not.toMatch(/^\s*(age|occupation|gender|bio),?\s*$/m);
    expect(src).not.toMatch(/r\.age|r\.occupation|r\.gender|p\.bio|Age:|Occupation:|Bio:/);
    expect(src).not.toMatch(/Age proximity/i);
  });
  it('still sends habits, interests, budget and move-in timing', () => {
    for (const k of ['Budget:', 'Move-in:', 'Sleep schedule:', 'Cleanliness:', 'Interests:', 'Smoking:']) expect(src).toContain(k);
  });
});
