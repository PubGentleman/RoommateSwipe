import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  GENDER_FIELD, GENDER_PREFERENCE_HELP, GENDER_PREFERENCE_CONFIRM, GENDER_TERMS_LINE, GENDER_TERMS_HARASSMENT_LINE,
  GENDER_PRIVACY_LINE, GENDER_PRIVACY_VARIANT,
} from '../constants/genderFieldCopy';
import { PRIVACY_FULL_DISCLOSURE, PRIVACY_BY_VARIANT, FORBIDDEN_PRIVACY_SENTENCES } from './fixtures/genderPrivacyVariants';
import { gateGenderPreferenceChange, isTurningGenderPreferenceOn, type GenderPreferenceConfirmStore } from '../utils/genderPreferenceConfirm';
import { scrubString, scrubSentryEvent, scrubContext } from '../lib/sentryScrub';
import { applyOptInGenderPreference, genderPreferenceAllows, normalizeSelfGender } from '../supabase/functions/_shared/matching/index.ts';

const read = (p: string) => fs.readFileSync(path.resolve(__dirname, '..', p), 'utf8');
const walk = (d: string): string[] => fs.readdirSync(path.resolve(__dirname, '..', d), { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? walk(`${d}/${e.name}`) : /\.(ts|tsx)$/.test(e.name) ? [`${d}/${e.name}`] : []);

describe('Legal edits, Dec 2 3:30 PM: exact texts', () => {
  it('GENDER_PREFERENCE_HELP (exact)', () => {
    expect(GENDER_PREFERENCE_HELP).toBe("Optional. If you choose a preference, you won't see people who haven't shared a gender, and they won't see you. Your gender also decides whether people with their own preference can see you. Skipping means no preference.");
  });
  it('GENDER_FIELD.help (exact)', () => {
    expect(GENDER_FIELD.help).toBe("Optional. You can skip it, change it or clear it any time. If you skip it, people who chose a roommate gender preference won't see you.");
  });
  it('Terms: gender line (exact) and the trans/nonbinary harassment sentence are in both Terms screens', () => {
    expect(GENDER_TERMS_LINE).toBe('Gender is optional and self-reported. Rhome does not verify it. Roommate gender preferences are chosen by users for sharing a home, and Rhome does not endorse or encourage them. We may change or remove this setting at any time.');
    expect(GENDER_TERMS_HARASSMENT_LINE).toBe('Harassing or discriminating against someone because they are trans or Non-binary breaches these Terms.');
    for (const f of ['screens/web/WebTermsOfServiceScreen.tsx', 'screens/shared/TermsOfServiceScreen.tsx']) {
      expect(read(f), f).toContain('GENDER_TERMS_HARASSMENT_LINE');
      expect(read(f), f).toContain('GENDER_TERMS_LINE');
    }
  });
  it('the old 2:45 PM sentence and every "not shown" visibility sentence exist in no source file, test or fixture', () => {
    expect(FORBIDDEN_PRIVACY_SENTENCES.length).toBeGreaterThanOrEqual(4);
    // Legal's Pi profiles Terms clause (EDITED.md section 2, Dec 29 2026) says Pi profiles are not displayed to other users or hosts.
    // That sentence is about Pi profiles, not gender visibility, so the files that carry it verbatim are excluded here.
    const piLegalFiles = new Set(['constants/piPolicyUpcoming.ts', 'components/legal/PiUpcomingLegalSection.tsx', 'tests/piPolicyUpcoming1229.test.ts']);
    const files = [...walk('screens'), ...walk('constants'), ...walk('components'), ...walk('tests'), ...walk('lib'), ...walk('utils')].filter((f) => !piLegalFiles.has(f));
    for (const f of files) for (const bad of FORBIDDEN_PRIVACY_SENTENCES) expect(read(f).toLowerCase(), `${f}`).not.toContain(bad.toLowerCase());
    expect(GENDER_PRIVACY_LINE).not.toMatch(/\bnever\b|private by default|not shown/i);
  });
});

describe('Privacy: full-disclosure text (Errol via Elon, 4:22 PM ET)', () => {
  it('exact text: other people may be able to see it; roommate-matching use; no listings, no analytics/advertising/AI', () => {
    expect(PRIVACY_FULL_DISCLOSURE).toBe('Gender is optional and self-reported, and we do not verify it. If you add it, other people using the app may be able to see it. We use it for roommate matching, including a roommate gender preference that you or someone else chooses. A roommate gender preference is off unless you turn it on. An individual host who lives in the unit, is renting a room or shared room there, and has confirmed the unit is not public housing and does not receive a government housing subsidy can turn on a setting in Settings to see and filter renters by gender, including Non-binary; this setting is off unless the host turns it on. Gender is hidden from, and cannot be used to filter renters by, hosts who do not live in the unit, brokers, agents, companies, or hosts renting out a whole unit. We do not use it for listings, and we do not send it to analytics, advertising partners or AI services.');
    expect(GENDER_PRIVACY_LINE).toBe(PRIVACY_FULL_DISCLOSURE);
    expect(GENDER_PRIVACY_LINE).toContain('other people using the app may be able to see it');
    expect(GENDER_PRIVACY_LINE).not.toMatch(/\bnot shown\b|only for roommate/i);
  });
  it('this build ships exactly the variant it declares', () => {
    expect(GENDER_PRIVACY_VARIANT).toBe('full_disclosure');
    expect(GENDER_PRIVACY_LINE).toBe(PRIVACY_BY_VARIANT[GENDER_PRIVACY_VARIANT]);
  });
  it('both Privacy screens render the line only when it exists', () => {
    for (const f of ['screens/web/WebPrivacyPolicyScreen.tsx', 'screens/shared/PrivacyPolicyScreen.tsx']) {
      expect(read(f), f).toMatch(/GENDER_PRIVACY_LINE \?/);
    }
  });
});

describe('one-time confirm before turning a roommate gender preference on', () => {
  const memory = () => {
    const seen = new Set<string>();
    const store: GenderPreferenceConfirmStore = { isConfirmed: async (u) => seen.has(u), markConfirmed: async (u) => { seen.add(u); } };
    return { seen, store };
  };
  it('the explainer uses the approved help text and has Confirm / Cancel', () => {
    expect(GENDER_PREFERENCE_CONFIRM.message).toBe(GENDER_PREFERENCE_HELP);
    expect(GENDER_PREFERENCE_CONFIRM.confirmText).toBe('Confirm');
    expect(GENDER_PREFERENCE_CONFIRM.cancelText).toBe('Cancel');
  });
  it('only turning a preference ON from none/any counts', () => {
    expect(isTurningGenderPreferenceOn('any', 'female_only')).toBe(true);
    expect(isTurningGenderPreferenceOn(null, 'same_gender')).toBe(true);
    expect(isTurningGenderPreferenceOn(undefined, 'male_only')).toBe(true);
    expect(isTurningGenderPreferenceOn('female_only', 'male_only')).toBe(false);
    expect(isTurningGenderPreferenceOn('female_only', 'any')).toBe(false);
    expect(isTurningGenderPreferenceOn('any', 'any')).toBe(false);
  });
  it('Cancel: not saved, and it asks again next time', async () => {
    const { seen, store } = memory();
    let asked = 0;
    const ask = async () => { asked++; return false; };
    expect(await gateGenderPreferenceChange({ prev: 'any', next: 'female_only', userId: 'u1', store, ask })).toBe(false);
    expect(await gateGenderPreferenceChange({ prev: 'any', next: 'female_only', userId: 'u1', store, ask })).toBe(false);
    expect(asked).toBe(2);
    expect(seen.size).toBe(0);
  });
  it('Confirm: saved, remembered, and the next change does not ask again', async () => {
    const { seen, store } = memory();
    let asked = 0;
    const ask = async () => { asked++; return true; };
    expect(await gateGenderPreferenceChange({ prev: 'any', next: 'male_only', userId: 'u1', store, ask })).toBe(true);
    expect(seen.has('u1')).toBe(true);
    expect(await gateGenderPreferenceChange({ prev: 'any', next: 'same_gender', userId: 'u1', store, ask })).toBe(true);
    expect(asked).toBe(1);
    expect(await gateGenderPreferenceChange({ prev: 'any', next: 'same_gender', userId: 'u2', store, ask })).toBe(true); // another person is asked on their own
    expect(asked).toBe(2);
  });
  it('turning it off or switching between preferences never asks', async () => {
    const { store } = memory();
    const ask = async () => { throw new Error('should not ask'); };
    expect(await gateGenderPreferenceChange({ prev: 'female_only', next: 'any', userId: 'u1', store, ask })).toBe(true);
    expect(await gateGenderPreferenceChange({ prev: 'female_only', next: 'male_only', userId: 'u1', store, ask })).toBe(true);
  });
  it('all five selectors (web and native) go through the gate and use the constants', () => {
    for (const f of ['screens/shared/ProfileQuestionnaireScreen.tsx', 'screens/renter/PiAutoMatchSettingsScreen.tsx', 'screens/renter/onboarding/RoommateOnboardingScreen.tsx',
      'screens/web/WebRoommateOnboardingScreen.tsx', 'screens/web/WebPiAutoMatchSettingsScreen.tsx']) {
      const src = read(f);
      // Dec 24 2026: the selectors became the shared opt-in toggle (components/RoommateGenderOptIn.tsx), which runs the same gate.
      expect(src, f).toContain('<RoommateGenderOptIn');
      const shared = read('components/RoommateGenderOptIn.tsx');
      expect(shared).toContain('gateGenderPreferenceChange(');
      expect(shared).toContain('GENDER_PREFERENCE_CONFIRM');
    }
  });
  it('the Pi settings screen saves only after the gate says yes', () => {
    const src = read('screens/renter/PiAutoMatchSettingsScreen.tsx');
    const i = src.indexOf('const handleGenderPrefChange');
    const body = src.slice(i, i + 700);
    expect(body.indexOf('gateGenderPreferenceChange')).toBeGreaterThan(-1);
    expect(body.indexOf('gateGenderPreferenceChange')).toBeLessThan(body.indexOf('savePreference('));
    expect(body).toMatch(/if \(!ok\) return;/);
  });
});

describe('gender_composition is not shown to other renters or to anyone (data untouched)', () => {
  it('no screen, component or service renders or reads it', () => {
    for (const f of [...walk('screens'), ...walk('components'), ...walk('services'), ...walk('hooks'), ...walk('utils')]) {
      expect(read(f), f).not.toMatch(/gender_composition/);
    }
  });
  it('no edge function writes it and no draft SQL deletes or rewrites it', () => {
    for (const f of walk('supabase/functions')) {
      if (f === 'supabase/functions/_shared/ai.ts') {
        // _shared/ai.ts lists gender_composition only to block it from ever reaching an AI model.
        expect(read(f), f).toContain("'gender_composition'");
        continue;
      }
      expect(read(f), f).not.toMatch(/gender_composition/);
    }
    const drafts = fs.readdirSync(path.resolve(__dirname, '../supabase/drafts/fixes')).filter((n) => n.endsWith('.sql') && !n.startsWith('37_'));
    for (const n of drafts) expect(read(`supabase/drafts/fixes/${n}`), n).not.toMatch(/(update|delete)[^;]*gender_composition|drop column[^;]*gender_composition/i);
  });
});

describe('Sentry and error tooling never receive gender or the preference', () => {
  it('scrubs gender-named keys, query params, JSON text and Postgres "Failing row" detail', () => {
    expect(scrubContext({ service: 's', gender: 'woman', household_gender_preference: 'female_only', nested: { gender_filter_opt_in: true, ok: 1 } }))
      .toEqual({ service: 's', gender: '[redacted]', household_gender_preference: '[redacted]', nested: { gender_filter_opt_in: '[redacted]', ok: 1 } });
    expect(scrubString('GET /rest/v1/profiles?select=id&household_gender_preference=eq.female_only&limit=1')).not.toMatch(/female_only/);
    expect(scrubString('{"gender":"woman","city":"NYC"}')).not.toMatch(/woman/);
    expect(scrubString('null value violates... Failing row contains (a, b, woman, c)')).not.toMatch(/woman/);
    expect(scrubString('plain message')).toBe('plain message');
  });
  it('is applied to events, breadcrumbs and captureError context', () => {
    const ev = scrubSentryEvent({ message: 'x', extra: { gender: 'man' }, breadcrumbs: [{ data: { url: 'https://x/rest/v1/users?gender=eq.man' } }] });
    expect(JSON.stringify(ev)).not.toMatch(/"man"|eq\.man/);
    const src = read('lib/sentry.ts');
    expect(src).toMatch(/beforeBreadcrumb\(breadcrumb\)/);
    expect(src).toContain('scrubSentryEvent(rawEvent)');
    expect(src).toContain('scrubContext(rawContext)');
  });
  it('no analytics or advertising SDK is present (only Sentry)', () => {
    const pkg = JSON.parse(read('package.json'));
    const deps = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies }).join(' ');
    expect(deps).not.toMatch(/analytics|mixpanel|amplitude|segment|posthog|appsflyer|adjust|facebook|branch|singular|firebase/i);
  });
  it('the AI payload logger writes only a hash and a length, never the prompt', () => {
    expect(read('supabase/functions/_shared/pi-utils.ts')).toMatch(/\[pi-payload\] feature=\$\{feature\} hash=\$\{h\} chars=\$\{prompt\.length\}/);
  });
});

describe('parity: skipping gender and having no preference behave identically w.r.t. filtering', () => {
  const GENDERS = [undefined, null, '', 'prefer_not_to_say', 'woman', 'man'] as const;
  const PREFS = ['any', 'female_only', 'male_only', 'same_gender', 'women_and_nonbinary'] as const;
  it('with no preference, a person is shown to and sees everyone whatever their own gender state (skipped or declared)', () => {
    for (const own of GENDERS) {
      for (const other of GENDERS) {
        const res = applyOptInGenderPreference({ viewerPref: 'any', viewerOptedIn: false, viewerGender: normalizeSelfGender(own as any) }, [{ item: 'c', gender: normalizeSelfGender(other as any), pref: 'any' as const, optedIn: false }]);
        expect(res.kept).toHaveLength(1);
        expect(res.hiddenUnknownGender).toBe(0);
      }
    }
  });
  it('a stored preference of "any" without opt-in is the same as no preference at all', () => {
    const cands = GENDERS.map((g, i) => ({ item: `c${i}`, gender: normalizeSelfGender(g as any), pref: 'any' as const, optedIn: false }));
    const a = applyOptInGenderPreference({ viewerPref: 'any', viewerOptedIn: false, viewerGender: undefined }, cands);
    const b = applyOptInGenderPreference({ viewerPref: 'female_only', viewerOptedIn: false, viewerGender: undefined }, cands); // stored but not opted in
    expect(b.kept).toEqual(a.kept);
  });
  it('skipped, null, empty and "prefer not to say" are one and the same "unknown" for every preference', () => {
    const unknowns = [undefined, null, '', 'prefer_not_to_say'];
    for (const p of PREFS) {
      const outs = unknowns.map((g) => genderPreferenceAllows(p, normalizeSelfGender('woman'), normalizeSelfGender(g as any)));
      expect(new Set(outs).size).toBe(1);
      expect(outs[0]).toBe(p === 'any' ? true : null);
    }
  });
  it('someone who skipped gender, with no preference, is treated like someone who declared one: neither is hidden by a no-preference person', () => {
    for (const viewerGender of ['woman', 'man', undefined] as const) {
      const cands = [undefined, 'woman', 'man'].map((g, i) => ({ item: `c${i}`, gender: normalizeSelfGender(g as any), pref: 'any' as const, optedIn: false }));
      expect(applyOptInGenderPreference({ viewerPref: 'any', viewerOptedIn: false, viewerGender: normalizeSelfGender(viewerGender as any) }, cands).kept).toHaveLength(3);
    }
  });
});
