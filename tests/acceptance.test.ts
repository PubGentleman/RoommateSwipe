/**
 * Autobot acceptance checks (/home/box/shared/roommate-app/acceptance-checks-autobot.md).
 * Stubbed providers only: no live Plaid, Stripe or Anthropic, no DB writes.
 * Green here = the software behaves as specified. It is NOT legal approval;
 * A9, B6 and C7 are for licensed counsel and are not tested.
 */
import { fileURLToPath } from 'node:url';
import { describe, it, expect, vi } from 'vitest';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { handlePlaidWebhook, type PlaidWebhookDeps } from '../supabase/functions/plaid-webhook/handler.ts';
import { identityOnlyCheckUpdate, webhookVerificationRequired, resolvePlaidEnv } from '../supabase/functions/_shared/plaid.ts';
import { ID_VERIFIED_BADGE_LABEL, ENHANCED_CHECK_ENABLED, SHOW_CRIMINAL_OR_CREDIT_BADGES, sandboxMayAwardBadge } from '../constants/verification';
import { backgroundCheckAllowed, BACKGROUND_CHECK_REQUIREMENT_ENABLED } from '../supabase/functions/_shared/matching/housingRules.ts';
import {
  serializeFullContext, serializeCompactContext, PiRefRegistry,
  PI_MATCH_INSIGHT_PERSONA, PI_RERANK_PERSONA, PI_PARSE_PERSONA, PI_HOST_PERSONA, PI_AUTO_ASSEMBLE_PERSONA,
} from '../supabase/functions/_shared/pi-utils.ts';
import {
  PI_ALLOWED_FIELDS, buildPiProfilePayload, validatePiOutput, filterHardNos,
  fromDbRow, scoreMatch, canonicalDealbreakers, canonicalQuiz, findDealbreaker, buildExclusionSet, rankDeck, CATEGORIES,
  FAIR_HOUSING_PROMPT_RULE,
} from '../supabase/functions/_shared/matching/index.ts';
import * as clientCore from '../utils/matchingCore';

const src = (p: string) => readFileSync(fileURLToPath(new URL('../' + p, import.meta.url).href), 'utf8');
const UUID = '7d9f2c1e-4b3a-4e8f-9c2d-1a2b3c4d5e6f';

// ---------------------------------------------------------------------------------------------
// A. Badge + Plaid webhook
// ---------------------------------------------------------------------------------------------
function plaidDeps(env: Record<string, string | undefined>, opts: { jwtOk?: boolean; idvStatus?: string } = {}) {
  const writes: Array<{ table: string; values: Record<string, unknown> }> = [];
  const fetchCalls: string[] = [];
  const deps: PlaidWebhookDeps = {
    env: (n) => env[n],
    verifyJwt: vi.fn(async () => !!opts.jwtOk),
    fetch: async (url) => { fetchCalls.push(url); return { ok: true, status: 200, json: async () => ({ status: opts.idvStatus ?? 'success', user: { client_user_id: 'u1' } }) }; },
    db: { from: (table) => ({ update: (values) => ({ eq: async () => { writes.push({ table, values }); return {}; } }) }) },
    notify: async () => {},
    now: () => new Date('2026-11-30T23:00:00Z'),
  };
  return { deps, writes, fetchCalls };
}
const idvEvent = JSON.stringify({ webhook_type: 'IDENTITY_VERIFICATION', identity_verification_id: 'idv_1' });
const post = (headers: Record<string, string> = {}) => new Request('https://x/plaid-webhook', { method: 'POST', body: idvEvent, headers });

describe('A. Criminal-clear badge and Plaid webhook', () => {
  for (const [label, headers] of [['missing', {}], ['empty', { 'Plaid-Verification': '' }]] as const) {
    it(`A1 secret set + ${label} Plaid-Verification header → 401, nothing written`, async () => {
      const { deps, writes, fetchCalls } = plaidDeps({ PLAID_ENV: 'sandbox', PLAID_WEBHOOK_SECRET: 'set' });
      const res = await handlePlaidWebhook(post(headers as any), deps);
      expect(res.status).toBe(401);
      expect(writes).toEqual([]);
      expect(fetchCalls).toEqual([]);
    });
  }
  it('A2 invalid signature → 401, nothing written', async () => {
    const { deps, writes } = plaidDeps({ PLAID_ENV: 'sandbox', PLAID_WEBHOOK_SECRET: 'set' }, { jwtOk: false });
    const res = await handlePlaidWebhook(post({ 'Plaid-Verification': 'bad.jwt.token' }), deps);
    expect(res.status).toBe(401);
    expect(writes).toEqual([]);
  });
  it('A3 production + no secret: verification still required; missing or bad header rejected', async () => {
    expect(webhookVerificationRequired('production', { secretSet: false })).toBe(true);
    for (const h of [{}, { 'Plaid-Verification': 'bad' }]) {
      const { deps, writes } = plaidDeps({ PLAID_ENV: 'production' }, { jwtOk: false });
      expect((await handlePlaidWebhook(post(h as any), deps)).status).toBe(401);
      expect(writes).toEqual([]);
    }
  });
  it('A4 identity success writes identity fields only (never criminal_clear / credit_score_range)', async () => {
    const { deps, writes } = plaidDeps({ PLAID_ENV: 'production' }, { jwtOk: true, idvStatus: 'success' });
    const res = await handlePlaidWebhook(post({ 'Plaid-Verification': 'good' }), deps);
    expect(res.status).toBe(200);
    expect(writes.length).toBeGreaterThan(0);
    for (const w of writes) {
      expect(Object.keys(w.values)).not.toContain('criminal_clear');
      expect(Object.keys(w.values)).not.toContain('credit_score_range');
      expect(JSON.stringify(w.values)).not.toMatch(/clear/i);
    }
    expect(identityOnlyCheckUpdate('success', 'x')).toEqual({ status: 'approved', identity_verified: true, completed_at: 'x' });
  });
  it('A5 PLAID_ENV unset → 503 (no default to sandbox); sandbox in a production app → 503', async () => {
    expect(resolvePlaidEnv(undefined)).toBeNull();
    for (const env of [{}, { PLAID_ENV: 'sandbox', APP_ENV: 'production' }]) {
      const { deps, writes } = plaidDeps(env, { jwtOk: true });
      expect((await handlePlaidWebhook(post({ 'Plaid-Verification': 'good' }), deps)).status).toBe(503);
      expect(writes).toEqual([]);
    }
    expect(sandboxMayAwardBadge(true)).toBe(false);
  });
  it('A6 host-visible badge surface has no criminal/credit fields; identity-only wording', () => {
    const mig = src('supabase/migrations/archive/legacy-baseline/20261130000400_identity_only_badges.sql');
    const view = mig.slice(mig.indexOf('CREATE VIEW public.public_background_badges'), mig.indexOf('GRANT SELECT ON public.public_background_badges'));
    expect(view).not.toMatch(/criminal_clear|credit_score_range/);
    expect(ID_VERIFIED_BADGE_LABEL).toBe('ID verified (identity only, not a background check)');
    expect(SHOW_CRIMINAL_OR_CREDIT_BADGES).toBe(false);
    const uiFiles = ['components/BackgroundCheckBadge.tsx', 'screens/shared/BackgroundCheckScreen.tsx', 'screens/host/BrowseRentersScreen.tsx', 'screens/host/RenterProfileDetailScreen.tsx'];
    for (const f of uiFiles) expect(src(f), f).not.toMatch(/['">]\s*Criminal\s*clear|Background Cleared|credit range/i);
  });
  it('A7 "Require Background Check" unavailable and a stored on-value is ignored; Enhanced hidden', () => {
    expect(BACKGROUND_CHECK_REQUIREMENT_ENABLED).toBe(false);
    for (const city of ['New York', 'Chicago', 'Austin']) expect(backgroundCheckAllowed({ city, state: 'NY' })).toBe(false);
    expect(src('services/listingService.ts')).toContain('if (out.requires_background_check && !backgroundCheckAllowed(out)) out.requires_background_check = false;');
    expect(ENHANCED_CHECK_ENABLED).toBe(false);
  });
  it('A8 migration nulls legacy values (file only; not run — needs Errol-approved backup)', () => {
    const mig = src('supabase/migrations/archive/legacy-baseline/20261130000400_identity_only_badges.sql');
    expect(mig).toContain('UPDATE public.background_checks SET criminal_clear = NULL');
    expect(mig).toMatch(/credit_score_range\s*=\s*NULL/);
  });
});

// ---------------------------------------------------------------------------------------------
// B. Pi data minimization
// ---------------------------------------------------------------------------------------------
const loadedUser = {
  id: UUID, full_name: 'Gabriel Gutierrez', first_name: 'Gabriel', name: 'Gabriel Gutierrez', display_name: 'Gabe',
  age: 32, birthday: '1994-03-21', date_of_birth: '1994-03-21', zodiac_sign: 'Aries', gender: 'man',
  occupation: 'Entrepreneur', email: 'gabe@example.com', phone: '+1 917 555 0100', photos: ['https://cdn/x.jpg'],
  income: 120000, credit_score_range: '700-749', criminal_clear: true, apartment_search_type: 'room',
  city: 'New York', address: '12 Main St Apt 4B', latitude: 40.7128, longitude: -74.006,
  household_gender_preference: 'female_only', preferred_tenant_gender: 'male_only', gender_composition: 'all_female',
  bio: 'I am a devout churchgoer and love brunch.',
};
const loadedProfile = {
  user_id: UUID, sleep_schedule: 'early', cleanliness: 'very_tidy', noise_tolerance: 2, guest_policy: 'rarely', smoking: 'no',
  pets: 'no_pets', budget_max: 2100, preferred_neighborhoods: ['Astoria'], move_in_date: '2027-01-15', work_hours: 'day', wfh_days: 2,
  personality_answers: { q3: 'clean_as_you_go', culturalOpenness: 'very', religion: 'catholic', priorityFactor: 'cleanliness' },
  ideal_roommate_text: 'Looking for a Christian woman under 30 who is tidy.',
  bio: 'Raw bio text', pi_parsed_preferences: { hard_nos: ['no kids'] }, genderPreference: 'same_gender', female_only: true,
};
const FORBIDDEN_VALUES = ['Gabriel', 'Gutierrez', 'Gabe', UUID, '32', '1994', 'Aries', 'Entrepreneur', 'gabe@example.com', '917', 'cdn/x.jpg',
  '120000', '700-749', '12 Main', 'Apt 4B', '40.71', '-74.00', 'female_only', 'male_only', 'same_gender', 'all_female', 'catholic', 'churchgoer',
  'Christian', 'under 30', 'Raw bio', 'no kids', 'Looking for'];
const FORBIDDEN_KEYS = ['name', 'first_name', 'age', 'birthday', 'zodiac', 'gender', 'occupation', 'culturalOpenness', 'bio', 'ideal_roommate_text',
  'hard_nos', 'apartment_search_type', 'income', 'credit', 'criminal', 'photo', 'address', 'latitude', 'longitude', 'email', 'phone', 'religion'];

describe('B. Pi data minimization', () => {
  const reg = new PiRefRegistry();
  const full = serializeFullContext(loadedUser, loadedProfile, 'USER A', reg);
  const compact = serializeCompactContext(UUID, loadedUser, loadedProfile, 77, reg);
  const payload = buildPiProfilePayload(fromDbRow(loadedUser, loadedProfile), new PiRefRegistry());

  for (const [name, text] of [['serializeFullContext', full], ['serializeCompactContext', compact], ['buildPiProfilePayload', JSON.stringify(payload)]] as const) {
    it(`B1 ${name}: no forbidden values`, () => { for (const v of FORBIDDEN_VALUES) expect(text, v).not.toContain(v); });
    it(`B1 ${name}: no forbidden keys`, () => {
      const keys = name === 'buildPiProfilePayload' ? Object.keys(payload) : [...text.matchAll(/^- (\w+):/gm)].map((m) => m[1]);
      for (const k of keys) for (const f of FORBIDDEN_KEYS) expect(k.toLowerCase(), `${k}~${f}`).not.toContain(f.toLowerCase());
    });
  }
  it('B1 people appear only as per-request refs (c1…); the map is not in the payload', () => {
    expect(full).toMatch(/\[c1\]/);
    expect(reg.resolve('c1')).toBe(UUID);
    expect(full + compact).not.toContain(UUID);
  });
  it('B2 every sent key is on the allowlist (or a documented alias)', () => {
    // Documented aliases vs Autobot's B2 list: budget_band = budget min/max (banded); move_in_window = move-in date (month);
    // household_habits = quiet hours / neutral kitchen practice quiz; shared_expenses = neutral utilities/groceries split.
    const allowed = new Set<string>([...PI_ALLOWED_FIELDS, 'ref']);
    for (const k of Object.keys(payload)) expect(allowed.has(k), k).toBe(true);
    expect(Object.keys(payload)).not.toContain('ideal_roommate_text');
  });
  it('B3 personas carry the protected-characteristics rule and no proxy asks', () => {
    for (const p of [PI_MATCH_INSIGHT_PERSONA, PI_RERANK_PERSONA, PI_PARSE_PERSONA, PI_HOST_PERSONA, PI_AUTO_ASSEMBLE_PERSONA]) {
      expect(p).toContain(FAIR_HOUSING_PROMPT_RULE);
    }
    expect(PI_RERANK_PERSONA).not.toMatch(/occupation compatibility/i);
    expect(PI_HOST_PERSONA).not.toMatch(/financial reliability/i);
    for (const f of ['ai-assistant', 'ai-match-assistant', 'match-chat', 'explain-match']) {
      expect(src(`supabase/functions/${f}/index.ts`), f).toMatch(/withFairHousingRule|FAIR_HOUSING_PROMPT_RULE/);
    }
  });
  it('B4 outputs mentioning protected traits are rejected; unknown ids dropped', () => {
    expect(validatePiOutput({ summary: 'Great fit, both are young women' }, { summary: 'string' })).toBeNull();
    expect(validatePiOutput({ summary: 'Both keep quiet evenings' }, { summary: 'string' })).toEqual({ summary: 'Both keep quiet evenings' });
    const r = new PiRefRegistry(); r.ref('real-1');
    expect(r.has('c1')).toBe(true);
    expect(r.has(UUID)).toBe(false);
    expect(r.has('c9')).toBe(false);
    expect(filterHardNos(['no kids', 'no Section 8', 'women only', 'no smoking indoors'])).toEqual(['no smoking indoors']);
  });
  it('B5 host-recommendation cache stores internal ids; names are looked up server-side for display', () => {
    const s = src('supabase/functions/pi-host-matchmaker/index.ts');
    expect(s).toContain('target_id: r._real');
    expect(s).toContain('// Display name is looked up server-side; the model never saw it.');
  });
});

// ---------------------------------------------------------------------------------------------
// C. Matching fixes
// ---------------------------------------------------------------------------------------------
const base = (id: string, over: Record<string, any> = {}) => ({
  user: { id, city: 'New York' },
  profile: {
    user_id: id, sleep_schedule: 'early', cleanliness: 'very_tidy', noise_tolerance: 2, guest_policy: 'rarely', smoking: 'no', pets: 'no_pets',
    budget_max: 2000, preferred_neighborhoods: ['Astoria'], move_in_date: '2027-01-15', work_hours: 'day', wfh_days: 2,
    personality_answers: { q1: 'quiet_night_in', q2: 'direct', q3: 'clean_as_you_go', q4: 'friendly', q5: 'flexible' },
    ...over,
  },
});
const P = (x: ReturnType<typeof base>) => fromDbRow(x.user, x.profile);

describe('C. Matching fixes', () => {
  it('C1 refinement-style quiz keys are read by the scorer (mapped to q1..q5)', () => {
    expect(canonicalQuiz({ commuteTime: 'remote', roommateRelationship: 'prefer_friends', kitchenHabits: 'clean_as_you_go' }))
      .toEqual({ q5: 'flexible', q4: 'friends', q3: 'clean_as_you_go' });
    const a = P(base('a')), b = P(base('b', { personality_answers: { commuteTime: 'remote', roommateRelationship: 'occasional_hangouts', kitchenHabits: 'clean_as_you_go' } }));
    const habits = scoreMatch(a, b).categories.find((c) => c.category === 'habits')!;
    expect(habits.similarity).not.toBeNull();
  });
  it('C2 a bare profile is not given a fake match score (confidence 0, marked incomplete, never a flat 47)', () => {
    const r = scoreMatch(P(base('a')), fromDbRow({ id: 'bare' }, {}));
    expect(r.score).not.toBe(47);
    expect(r.categories.every((c) => c.similarity === null || ['location'].includes(c.category))).toBe(true);
    const bare = scoreMatch(fromDbRow({ id: 'x' }, {}), fromDbRow({ id: 'y' }, {}));
    expect(bare.confidence).toBe(0);
    expect(src('utils/matchingAlgorithm.ts')).toContain("if (result.confidence === 0) notes.push('Limited profile data");
    expect(src('utils/matchingAlgorithm.ts')).not.toMatch(/return\s+47\b|totalScore:\s*47\b/);
  });
  it('C3 onboarding dealbreaker ids map to the filter ids and fire on conflict', () => {
    expect(canonicalDealbreakers(['smoking', 'pets', 'overnight_guests', 'drinking', 'loud_music', 'drugs']))
      .toEqual(['no_smoking_indoors', 'no_pets', 'no_overnight_guests', 'no_heavy_drinking', 'no_loud_music', 'no_drugs']);
    const cases: Array<[string, Record<string, any>, Record<string, any>]> = [
      ['smoking', { smoking: 'yes' }, { smoking: 'no' }],
      ['pets', { pets: 'have_pets' }, { pets: 'no_pets' }],
      ['overnight_guests', { guest_policy: 'frequently' }, { guest_policy: 'prefer_no_guests' }],
      ['drinking', { drinking: 'heavy' }, { drinking: 'none' }],
      ['loud_music', { noise_tolerance: 5 }, { noise_tolerance: 1 }],
      ['drugs', { drugs_in_home: true }, { drugs_in_home: false }],
    ];
    for (const [id, conflict, ok] of cases) {
      const viewer = P(base('v', { dealbreakers: [id] }));
      expect(findDealbreaker(viewer, P(base('c', conflict))), `${id} conflict`).not.toBeNull();
      expect(scoreMatch(viewer, P(base('c', conflict))).score, `${id} score 0`).toBe(0);
      expect(findDealbreaker(viewer, P(base('d', ok))), `${id} compatible`).toBeNull();
    }
  });
  it('C4 swipe history respected: liked / passed / blocked / matched / self never in the normal deck', () => {
    const ex = buildExclusionSet({
      userId: 'me', blockedIds: ['blk'], matchedIds: ['m'], stage: 'normal',
      swipes: [{ recipient_id: 'liked', action: 'like' }, { recipient_id: 'passed', action: 'pass', created_at: '2026-01-01' }] as any,
    });
    for (const id of ['me', 'blk', 'm', 'liked', 'passed']) expect(ex.has(id)).toBe(true);
    const ds = src('services/discoverService.ts');
    expect(ds).toContain("buildExclusionSet({ userId, blockedIds: blocked, swipes, matchedIds, stage: 'normal' })");
    expect(ds).not.toMatch(/BETA_MODE|ALWAYS_SHOW|ignoreSwipeHistory/i);
  });
  it('C5 twins differing only in age / gender / culture / zodiac / occupation score and rank identically', () => {
    const viewer = P(base('v'));
    const twin = (id: string, extraUser: Record<string, any>, extraProfile: Record<string, any> = {}) =>
      fromDbRow({ id, city: 'New York', ...extraUser }, { ...base(id).profile, ...extraProfile });
    const variants = [
      twin('t-age-22', { age: 22, birthday: '2004-05-01' }), twin('t-age-58', { age: 58, birthday: '1968-05-01' }),
      twin('t-man', { gender: 'man' }), twin('t-woman', { gender: 'woman' }),
      twin('t-cult', {}, { personality_answers: { ...base('x').profile.personality_answers, culturalOpenness: 'not_important', religion: 'muslim' } }),
      twin('t-zod', { zodiac_sign: 'Scorpio' }), twin('t-occ', { occupation: 'Graduate Student' }),
    ];
    const scores = variants.map((v) => scoreMatch(viewer, v).score);
    expect(new Set(scores).size).toBe(1);
    expect(CATEGORIES as readonly string[]).not.toContain('age');
    expect(CATEGORIES as readonly string[]).not.toContain('zodiac');
    const deck = rankDeck({ viewer, candidates: variants.map((p) => ({ item: p.id, profile: p })), signalCount: 50, seed: 's', epsilon: 0 });
    expect(new Set(deck.map((d) => d.rank)).size).toBe(1);
  });
  it('C6 client and server use the same scorer (no drift)', () => {
    expect(clientCore.scoreMatch).toBe(scoreMatch);
    expect(src('supabase/functions/calculate-match-scores/index.ts')).toContain("import { fromDbRow, scoreMatch, featureVector, MATCHING_MODEL_VERSION } from '../_shared/matching/index.ts'");
    expect(src('utils/matchingAlgorithm.ts')).not.toMatch(/calculatePersonalityScore\s*=|function calculatePersonalityScore/);
  });
});
