import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { GENDER_PREFERENCES_ENABLED } from '../constants/featureFlags';
import { GENDER_PREFERENCES_ENABLED as SHARED } from '../supabase/functions/_shared/featureFlags.ts';
import { checkGenderCompliance } from '../utils/matchingAlgorithm';
import { withGenderOptIn } from '../utils/genderPreferenceOptIn';
import { GENDER_PREFERENCE_HELP, GENDER_FIELD, GENDER_TERMS_LINE, GENDER_PRIVACY_LINE } from '../constants/genderFieldCopy';
import { keepServerAllowedCandidates, normalizeGenderPreference, normalizeSelfGender, genderPreferenceAllows } from '../supabase/functions/_shared/matching/index.ts';

const read = (p: string) => fs.readFileSync(path.resolve(__dirname, '..', p), 'utf8');

describe('ROOMMATE gender preference is ON (Forever, Dec 2 2026, 3:09 PM ET)', () => {
  it('one constant, true, shared by the app and the Edge Functions', () => {
    expect(SHARED).toBe(true);
    expect(GENDER_PREFERENCES_ENABLED).toBe(true);
  });

  it('group compliance applies opted-in preferences (unknown gender never passes an opted-in preference)', () => {
    const m = (id: string, gender: string, pref: string, optIn = true) => ({ id, gender, household_gender_preference: pref, gender_filter_opt_in: optIn, profileData: {} }) as any;
    expect(checkGenderCompliance([m('a', 'woman', 'female_only'), m('b', 'woman', 'any'), m('c', 'woman', 'any')])).toBe(true);
    expect(checkGenderCompliance([m('a', 'woman', 'female_only'), m('b', 'man', 'any')])).toBe(false);
    expect(checkGenderCompliance([m('a', 'woman', 'female_only'), m('b', '', 'any')])).toBe(false);
    expect(checkGenderCompliance([m('a', 'woman', 'female_only', false), m('b', 'man', 'any')])).toBe(true); // stored but not opted in
  });

  it('pi-auto-assemble applies the stored preferences again, for new candidates and for existing members (read from profiles)', () => {
    const src = read('supabase/functions/pi-auto-assemble/index.ts');
    expect(src).toMatch(/if \(!GENDER_PREFERENCES_ENABLED\) return true;/);
    expect(src).toMatch(/\.from\('profiles'\)\s*\.select\('user_id, household_gender_preference, gender_filter_opt_in'\)/);
    expect(src).not.toMatch(/u\.gender_filter_opt_in|u\.household_gender_preference/); // those columns do not exist on users
    for (const mirror of ['supabase/drafts/fixes/functions/pi-auto-assemble/index.ts']) expect(read(mirror)).toBe(src);
  });
});

describe('server-side filter wiring (draft 52): roommate deck and group suggestions only', () => {
  const rows = ['a', 'b', 'c'].map((id) => ({ id, profile: { household_gender_preference: id === 'c' ? 'female_only' : 'any', gender_filter_opt_in: id === 'c' } }));
  const ctx = (viewerOptedIn: boolean) => ({ viewerOptedIn, candidateOptedIn: (r: any) => r.profile.gender_filter_opt_in === true });
  it('only the ids the server returned stay in the deck', () => {
    expect(keepServerAllowedCandidates(rows, new Set(['a']), ctx(false)).map((r) => r.id)).toEqual(['a']);
    expect(keepServerAllowedCandidates(rows, new Set(), ctx(true))).toEqual([]);
  });
  it('fails closed when the server filter is unavailable: nobody who opted in, and nobody at all for an opted-in viewer', () => {
    expect(keepServerAllowedCandidates(rows, 'unavailable', ctx(false)).map((r) => r.id)).toEqual(['a', 'b']);
    expect(keepServerAllowedCandidates(rows, 'unavailable', ctx(true))).toEqual([]);
  });
  it('the deck uses it and surfaces no hidden count when the server filter is used', () => {
    const deck = read('services/discoverService.ts');
    expect(deck).toMatch(/if \(params\.genderAllowedIds\) \{\s*rows = keepServerAllowedCandidates\(/);
    expect(deck).toMatch(/let hiddenUnknownGender = 0;/);
  });
  it('getSwipeDeck and getSuggestedGroupMembers call the RPC and fail closed; nothing else calls it', () => {
    const deck = read('services/discoverService.ts');
    expect(deck).toMatch(/filterRoommateCandidateIds\(deckRows\.map\(\(r\) => r\.id\), \{ viewerPref: explicitPref \?\? null \}\)/);
    expect(deck).toMatch(/genderFilter\.ok \? genderFilter\.allowed : 'unavailable'/);
    const grp = read('utils/groupSuggestions.ts');
    expect(grp).toMatch(/filterRoommateCandidateIds\(candidates\.map\(\(c: any\) => c\.id\), \{ groupId \}\)/);
    expect(grp).toMatch(/if \(!genderFilter\.ok\) return \[\];/);
    expect(read('services/roommateGenderFilter.ts')).toMatch(/supabase\.rpc\('filter_roommate_candidates'/);
  });
});

describe('the RPC client (services/roommateGenderFilter.ts)', () => {
  const calls: any[] = [];
  let result: any = { data: [], error: null };
  beforeEach(() => { calls.length = 0; result = { data: [], error: null }; vi.resetModules(); });
  const load = async () => {
    vi.doMock('../lib/supabase', () => ({ supabase: { rpc: async (name: string, args: any) => { calls.push({ name, args }); return typeof result === 'function' ? result(args) : result; } } }));
    return (await import('../services/roommateGenderFilter')).filterRoommateCandidateIds;
  };
  it('returns the allowed ids, passes the group id and the deck chip choice, never anything else', async () => {
    const f = await load();
    result = { data: ['a', 'c'], error: null };
    const r = await f(['a', 'b', 'c', 'a'], { groupId: 'g1', viewerPref: 'female_only' });
    expect(r).toEqual({ ok: true, allowed: new Set(['a', 'c']) });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toEqual({ name: 'filter_roommate_candidates', args: { p_candidate_ids: ['a', 'b', 'c'], p_group_id: 'g1', p_viewer_pref: 'female_only' } });
  });
  it('splits more than 200 ids into several calls (the function refuses more than 200)', async () => {
    const f = await load();
    const ids = Array.from({ length: 450 }, (_, i) => `id${i}`);
    result = (args: any) => ({ data: args.p_candidate_ids.slice(0, 1), error: null });
    const r = await f(ids);
    expect(calls.map((c) => c.args.p_candidate_ids.length)).toEqual([200, 200, 50]);
    expect(r.ok && r.allowed.size).toBe(3);
  });
  it('any error means { ok: false } so the caller fails closed', async () => {
    const f = await load();
    result = { data: null, error: { message: 'boom' } };
    expect(await f(['a'])).toEqual({ ok: false });
  });
});

describe('picking a preference IS the opt-in, in every settings screen', () => {
  it('withGenderOptIn', () => {
    expect(withGenderOptIn({ household_gender_preference: 'female_only' }).gender_filter_opt_in).toBe(true);
    expect(withGenderOptIn({ household_gender_preference: 'same_gender' }).gender_filter_opt_in).toBe(true);
    expect(withGenderOptIn({ household_gender_preference: 'any' }).gender_filter_opt_in).toBe(false);
    expect(withGenderOptIn({ household_gender_preference: 'junk' }).gender_filter_opt_in).toBe(false);
    expect(withGenderOptIn({ gender_filter_opt_in: true, household_gender_preference: 'any' }).gender_filter_opt_in).toBe(true); // explicit value wins
    const untouched = { budget_max: 1 } as any;
    expect(withGenderOptIn(untouched)).toBe(untouched);
  });
  it('the profile save path and the Pi auto-match save path both use it', () => {
    expect(read('services/profileService.ts')).toMatch(/\.\.\.withGenderOptIn\(updates\)/);
    expect(read('services/piAutoMatchService.ts')).toMatch(/\.update\(withGenderOptIn\(preferences\)\)/);
  });
});

describe('what the screens tell people (Legal: say what the setting does)', () => {
  it('help text is shown beside every roommate preference selector and says unknown gender may not appear', () => {
    expect(GENDER_PREFERENCE_HELP).toMatch(/you won't see people who haven't shared a gender, and they won't see you/);
    expect(GENDER_PREFERENCE_HELP).toMatch(/Skipping means no preference/);
    for (const f of ['screens/shared/ProfileQuestionnaireScreen.tsx', 'screens/renter/PiAutoMatchSettingsScreen.tsx', 'screens/web/WebPiAutoMatchSettingsScreen.tsx',
      'screens/renter/onboarding/RoommateOnboardingScreen.tsx', 'screens/web/WebRoommateOnboardingScreen.tsx']) {
      // Dec 24 2026: help text lives in the shared opt-in toggle those screens render.
      expect(read(f), f).toContain('<RoommateGenderOptIn');
      expect(read('components/RoommateGenderOptIn.tsx')).toContain('GENDER_PREFERENCE_HELP');
    }
  });
  it('the gender field help no longer says skipping never changes your matches (false with the preference on)', () => {
    expect(GENDER_FIELD.help).not.toMatch(/never changes your matches/i);
    expect(GENDER_FIELD.help).toMatch(/people who chose a roommate gender preference won't see you/);
  });
});

describe('Privacy and Terms say what ships', () => {
  it('the Privacy line names the roommate-only use of gender and makes no absolute promise', () => {
    expect(String(GENDER_PRIVACY_LINE)).not.toMatch(/\bnever\b|private by default/i);
    expect(GENDER_PRIVACY_LINE).toMatch(/We use it for roommate matching, including roommate gender preferences/);
    expect(GENDER_PRIVACY_LINE).toMatch(/do not use it for any other listings/);
  });
  it('the Terms line is Legal\'s Dec 2 3:30 PM wording (exact)', () => {
    expect(GENDER_TERMS_LINE).toBe("Gender preferences are allowed only for roommates and for rooms in a home the host lives in and shares. They're chosen by users, and Rhome does not endorse or encourage them. Hosts who don't live in the home can't use them.");
  });
});

describe('TypeScript and SQL agree on the matching rules (draft 52 parity)', () => {
  it('the SQL test file embeds the matrix generated from deck.ts (180 cells) and passed on the live database as an aborting test', () => {
    const sqlTest = path.resolve(__dirname, '../supabase/drafts/fixes/52_roommate_gender_filter_rpc.test_always_aborts.sql');
    const sql = fs.readFileSync(sqlTest, 'utf8');
    const cells: string[] = [];
    const gs = [undefined, 'woman', 'man', 'nonbinary', 'self_describe', 'prefer_not_to_say'] as const;
    for (const p of ['any', 'female_only', 'male_only', 'same_gender', 'women_and_nonbinary'] as const)
      for (const o of gs) for (const c of gs) {
        const r = genderPreferenceAllows(p, o as any, c as any);
        cells.push(`${p}/${o ?? 'null'}/${c ?? 'null'}=${r === null ? 'null' : r}`);
      }
    expect(cells).toHaveLength(180);
    expect(sql).toContain(cells.join('|'));
    const raws = ['Female', 'woman', 'F', 'male', 'Man', 'm', 'other', 'Non binary', 'non-binary', 'enby', 'self-describe', 'self_described', 'Prefer not to say', 'prefer_not_to_say', ' m ', '', 'xyz'];
    expect(sql).toContain(raws.map((r) => `${r}=>${normalizeSelfGender(r) ?? 'null'}`).join('|'));
    const prefs = ['any', 'female_only', 'male_only', 'same_gender', 'women_and_nonbinary', 'Female_Only', '', 'bogus'];
    expect(sql).toContain(prefs.map((r) => `${r}=>${normalizeGenderPreference(r)}`).join('|'));
  });
  it('draft 52 and its rollback are mirrored into the repo', () => {
    for (const f of ['52_roommate_gender_filter_rpc.sql', '52_roommate_gender_filter_rpc.rollback.sql', '52_roommate_gender_filter_rpc.test_always_aborts.sql']) {
      expect(fs.existsSync(path.resolve(__dirname, '../supabase/drafts/fixes', f)), f).toBe(true);
    }
  });
});

describe('stored values are only written from the roommate screens', () => {
  const writers = [
    'screens/web/WebRoommatesScreen.tsx', 'screens/renter/RoommatesScreen.tsx',
    'screens/shared/ProfileQuestionnaireScreen.tsx', 'screens/web/WebPiAutoMatchSettingsScreen.tsx', 'screens/web/WebRoommateOnboardingScreen.tsx',
    'screens/renter/onboarding/RoommateOnboardingScreen.tsx', 'utils/genderPreferenceOptIn.ts', 'services/piAutoMatchService.ts', 'services/profileService.ts',
  ];
  it('no listing or host file writes any of the three columns; no other client file writes them', () => {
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
});
