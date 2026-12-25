import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  stripPii, scrubForPi, sanitizeStructured, containsBlockedField, listingLogistics, asksForMoneyOrNegotiation,
  deterministicBreakdown, breakdownCacheKey, buildBreakdownPrompt, buildQaPrompt, outboundIsClean, nyDayStartIso,
  PI_LIVE_BLOCKED_FIELDS, PI_LIVE_LISTING_COLUMNS, PI_LIVE_PROFILE_COLUMNS, PAUSED_MESSAGE, PI_LIVE_BETA_DAILY_LIMIT,
} from '../supabase/functions/_shared/piLiveCore';
import { handlePiLiveQa, handlePiListingBreakdown, type PiLiveDeps, type PiLiveStore } from '../supabase/functions/_shared/piLiveHandler';
import { featureEnabled, createAiClient } from '../supabase/functions/_shared/ai';
import { BLOCKED_AI_PROFILE_FIELDS } from '../supabase/functions/ai-neighborhood-info/listingQuery';
import { askPiLive, getPiListingBreakdown, computeBudgetDelta, PI_LIVE_CHIPS } from '../services/piLiveAiService';

const root = path.resolve(__dirname, '..');
const USER = '11111111-1111-4111-8111-111111111111';
const LISTING = '22222222-2222-4222-8222-222222222222';

const listingRow = {
  id: LISTING, title: 'Sunny room near the L', description: 'Bright room. Contact me at host@example.com or 718-555-0142. Located at 123 Knickerbocker Ave. Great for young professionals.',
  rent: 1600, bedrooms: 3, bathrooms: 1, city: 'Brooklyn', state: 'NY', zip_code: '11237', neighborhood: 'Bushwick', room_type: 'private_room',
  amenities: ['wifi', 'laundry'], available_date: '2027-01-15', lease_term: '12_months', pet_policy: 'cats_ok', host_lives_in: false,
  transit_info: { lines: ['L', 'M'] }, transit_score: 88, walk_score: 95, updated_at: '2026-12-20T10:00:00+00:00',
  is_active: true, is_paused: false, is_rented: false, auto_hidden: false,
};
const profileRow = {
  budget_min: 1200, budget_max: 1800, budget_no_limit: false, preferred_neighborhoods: ['Bushwick'], sleep_schedule: 'early_bird',
  cleanliness: 4, pets: 'none', preferred_trains: ['L'], move_in_date: '2027-01-10',
  // blocked fields that must never leave the server even if a select accidentally returned them
  gender: 'female', pronouns: 'she/her', age: 29, birthday: '1997-01-01', zodiac_sign: 'capricorn', occupation: 'nurse', what_i_do: 'nurse',
};

function makeStore(over: Partial<PiLiveStore> = {}) {
  const cache = new Map<string, any>();
  const calls: any[] = [];
  const notes: string[] = [];
  const store: PiLiveStore & { calls: any[]; notes: string[]; cache: Map<string, any> } = {
    calls, notes, cache,
    getProfile: async () => profileRow,
    getListing: async () => listingRow,
    getSavedListings: async () => [listingRow, { ...listingRow, id: 'x', rent: 1400, neighborhood: 'Ridgewood', title: 'Ridgewood room' }],
    countUserCallsToday: async () => 0,
    recordUserCall: async (_u, tokens, model) => { calls.push({ tokens, model }); },
    getCachedBreakdown: async (id, up) => cache.get(breakdownCacheKey(id, up)) ?? null,
    putCachedBreakdown: async (id, up, b) => { cache.set(breakdownCacheKey(id, up), b); },
    learningOptIn: async () => false,
    storeLearningNote: async (_u, n) => { notes.push(n); },
    ...over,
  };
  return store;
}

function deps(over: Partial<PiLiveDeps> = {}, store = makeStore()): PiLiveDeps & { store: any; aiSpy: ReturnType<typeof vi.fn> } {
  const aiSpy = vi.fn(async () => ({ ok: true, text: 'Around $1,600 is a typical range for a private room in Bushwick, but check current listings.', model: 'grok-4.3', usage: { totalTokens: 300 } }));
  return { store, ai: aiSpy as any, aiSpy, parseJson: (r: { text: string }) => { try { return JSON.parse(r.text); } catch { return null; } }, featureEnabled: () => true, nyDayStartIso, ...over } as any;
}

describe('Pi Phase 2: Fair Housing + PII stripping before every AI call', () => {
  it('blocklist covers the standing BLOCKED_AI_PROFILE_FIELDS plus pronouns, race, religion, familial status, disability, income source and PII', () => {
    for (const f of BLOCKED_AI_PROFILE_FIELDS) expect(PI_LIVE_BLOCKED_FIELDS).toContain(f);
    for (const f of ['pronouns', 'race', 'religion', 'familial_status', 'disability', 'source_of_income', 'email', 'phone', 'address']) expect(PI_LIVE_BLOCKED_FIELDS).toContain(f);
  });

  it('select lists never include blocked columns or street address', () => {
    for (const cols of [PI_LIVE_LISTING_COLUMNS, PI_LIVE_PROFILE_COLUMNS]) {
      const set = cols.split(',').map((c) => c.trim());
      for (const f of PI_LIVE_BLOCKED_FIELDS) if (f !== 'id') expect(set, f).not.toContain(f); // 'id' is the listing key used for lookup/caching, never put in a prompt
    }
  });

  it('drops blocked and non-allowlisted keys from structured input', () => {
    const safe = sanitizeStructured(profileRow);
    expect(containsBlockedField(safe)).toBeNull();
    expect(safe).toMatchObject({ budget_max: 1800, sleep_schedule: 'early_bird' });
    for (const k of ['gender', 'pronouns', 'age', 'birthday', 'zodiac_sign', 'occupation', 'what_i_do']) expect(safe).not.toHaveProperty(k);
  });

  it('strips emails, phones, street addresses, URLs, handles, pronoun declarations and labelled person fields from free text', () => {
    const s = stripPii('Email me at jane.doe@example.com or (718) 555-0142. I live at 45 Troutman Street Apt 2. See www.example.com/x @janedoe. Pronouns: she/her. Gender: female. Occupation: nurse');
    expect(s).not.toMatch(/jane\.doe@|555-0142|Troutman|example\.com|janedoe|she\/her|female|nurse/);
  });

  it('drops sentences that mention protected characteristics', () => {
    const s = scrubForPi('Is $1,600 realistic in Bushwick? I am a 29 year old woman. What should I ask before touring?');
    expect(s).toContain('$1,600 realistic in Bushwick');
    expect(s).toContain('before touring');
    expect(s).not.toMatch(/29 year old|woman/);
  });

  it('listing logistics never carry description PII, address or host identity', () => {
    const l = listingLogistics({ ...listingRow, address: '123 Knickerbocker Ave', host_name: 'Sam', preferred_tenant_gender: 'female' });
    const json = JSON.stringify(l);
    expect(json).not.toMatch(/host@example|555-0142|Knickerbocker|young professionals|Sam|preferred_tenant_gender/);
    expect(l).toMatchObject({ rent: 1600, neighborhood: 'Bushwick', transit_lines: ['L', 'M'] });
  });

  it('Q&A prompt sent to the model is clean even with hostile input and history', () => {
    const p = buildQaPrompt({
      question: 'Is $1,600 realistic in Bushwick? My email is me@example.com',
      history: [{ role: 'user', content: 'Call 917-555-0199' }, { role: 'assistant', content: 'Sure' }],
      profile: profileRow, listing: listingRow,
    });
    const all = p.system + JSON.stringify(p.messages) + JSON.stringify(p.payload);
    expect(all).not.toMatch(/me@example|917-555|female|she\/her|capricorn|nurse|1997/);
    expect(containsBlockedField(p.payload)).toBeNull();
    expect(outboundIsClean(p.system, p.messages)).toBe(true);
  });

  it('breakdown prompt is logistics only', () => {
    const p = buildBreakdownPrompt({ ...listingRow, host_name: 'Sam' });
    expect(JSON.stringify(p)).not.toMatch(/host@example|555-0142|Knickerbocker|Sam/);
    expect(p.system).toMatch(/Fair housing rule/);
  });
});

describe('Pi Phase 2: live Q&A', () => {
  it('answers a normal question through the AI client and records usage', async () => {
    const d = deps();
    const r = await handlePiLiveQa(USER, { question: 'Is $1,600 realistic in Bushwick?' }, d);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ ok: true, source: 'ai', live: true });
    expect(String(r.body.answer)).toContain('Bushwick');
    expect(d.aiSpy).toHaveBeenCalledTimes(1);
    expect(d.aiSpy.mock.calls[0][0]).toMatchObject({ feature: 'pi-live-qa', tier: 'fast' });
    expect(d.store.calls).toHaveLength(1);
  });

  it('requires auth and a question', async () => {
    expect((await handlePiLiveQa(null, { question: 'hi' }, deps())).status).toBe(401);
    expect((await handlePiLiveQa(USER, {}, deps())).status).toBe(400);
  });

  it('never sends lease negotiation or money requests to the model', async () => {
    expect(asksForMoneyOrNegotiation('Can you negotiate the rent down for me?')).toBe(true);
    const d = deps();
    const r = await handlePiLiveQa(USER, { question: 'Can you negotiate the rent down and pay the deposit via Zelle?' }, d);
    expect(d.aiSpy).not.toHaveBeenCalled();
    expect(r.status).toBe(200);
    expect(String(r.body.answer)).toMatch(/can't negotiate leases or handle payments/);
  });

  it('replaces an answer that mentions a protected characteristic with the fallback', async () => {
    const d = deps({ ai: (async () => ({ ok: true, text: 'This area is popular with young professionals and women.' })) as any });
    const r = await handlePiLiveQa(USER, { question: 'What should I ask before touring?' }, d);
    expect(r.body).toMatchObject({ source: 'fallback', fallbackReason: 'guardrail', message: PAUSED_MESSAGE });
  });

  it('supports the 3 prompt chips', async () => {
    expect(PI_LIVE_CHIPS.map((c) => c.label)).toEqual(['Refine my filters', 'Compare my saved rooms', 'Help me write an intro']);
    const d1 = deps({ ai: (async () => ({ ok: true, text: JSON.stringify({ summary: 'Try widening Bushwick', filterDiff: [{ filter: 'budget_max', from: '1800', to: '1900', reason: 'more rooms' }, { filter: 'gender', to: 'x' }] }) })) as any });
    const r1 = await handlePiLiveQa(USER, { chip: 'refine_filters', question: 'I keep passing on rooms over budget' }, d1);
    expect(r1.body.source).toBe('ai');
    expect(r1.body.filterDiff).toEqual([{ filter: 'budget_max', from: '1800', to: '1900', reason: 'more rooms' }]);

    const d2 = deps();
    const r2 = await handlePiLiveQa(USER, { chip: 'compare_saved' }, d2);
    expect(r2.body).toMatchObject({ source: 'ai', chip: 'compare_saved' });
    expect(JSON.stringify(d2.aiSpy.mock.calls[0][0].messages)).toContain('SAVED LISTINGS');

    const d3 = deps();
    const r3 = await handlePiLiveQa(USER, { chip: 'write_intro' }, d3);
    expect(r3.body).toMatchObject({ source: 'ai', chip: 'write_intro' });
    const sent = JSON.stringify(d3.aiSpy.mock.calls[0][0]);
    expect(sent).toContain('early_bird');
    expect(sent).not.toMatch(/nurse|female|capricorn/);

    const d4 = deps({}, makeStore({ getSavedListings: async () => [listingRow] }));
    const r4 = await handlePiLiveQa(USER, { chip: 'compare_saved' }, d4);
    expect(r4.body.source).toBe('fallback');
    expect(d4.aiSpy).not.toHaveBeenCalled();
  });
});

describe('Pi Phase 2: kill switch, feature flag, $3/day cap and beta per-user limit', () => {
  it('new features are OFF unless AI_PI_CHAT_ENABLED=true, and an explicit false wins', () => {
    for (const f of ['pi-live-qa', 'pi-listing-breakdown']) {
      expect(featureEnabled(f, () => undefined)).toBe(false);
      expect(featureEnabled(f, (k) => (k === 'AI_PI_CHAT_ENABLED' ? 'true' : undefined))).toBe(true);
      expect(featureEnabled(f, (k) => (k === 'AI_PI_CHAT_ENABLED' ? 'true' : k === 'AI_FEATURE_PI_LIVE_QA_ENABLED' || k === 'AI_FEATURE_PI_LISTING_BREAKDOWN_ENABLED' ? 'false' : undefined))).toBe(false);
    }
  });

  it('feature disabled -> structured fallback, no AI call', async () => {
    const d = deps({ featureEnabled: (f) => featureEnabled(f, () => undefined) });
    const r = await handlePiLiveQa(USER, { question: 'What should I ask before touring?', listingId: LISTING }, d);
    expect(d.aiSpy).not.toHaveBeenCalled();
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ source: 'fallback', live: false, message: PAUSED_MESSAGE, fallbackReason: 'disabled' });
    expect((r.body.logisticsTable as any[]).some((x) => x.label === 'Rent')).toBe(true);
    expect((r.body.whyYouMatch as string[]).length).toBeGreaterThan(0);
  });

  it('beta limit: 10 live calls per user per NY day', async () => {
    expect(PI_LIVE_BETA_DAILY_LIMIT).toBe(10);
    const d = deps({}, makeStore({ countUserCallsToday: async () => 10 }));
    const r = await handlePiLiveQa(USER, { question: 'What should I ask before touring?' }, d);
    expect(d.aiSpy).not.toHaveBeenCalled();
    expect(r.body).toMatchObject({ source: 'fallback', fallbackReason: 'rate_limited' });
    const ok = deps({}, makeStore({ countUserCallsToday: async () => 9 }));
    expect((await handlePiLiveQa(USER, { question: 'What should I ask before touring?' }, ok)).body.source).toBe('ai');
  });

  it('fails closed when the per-user count cannot be read', async () => {
    const d = deps({}, makeStore({ countUserCallsToday: async () => { throw new Error('down'); } }));
    const r = await handlePiLiveQa(USER, { question: 'What should I ask before touring?' }, d);
    expect(d.aiSpy).not.toHaveBeenCalled();
    expect(r.body.fallbackReason).toBe('usage_unavailable');
  });

  it('NY day start is midnight America/New_York (EST and EDT)', () => {
    expect(nyDayStartIso(new Date('2026-12-25T19:00:00Z'))).toBe('2026-12-25T05:00:00.000Z');
    expect(nyDayStartIso(new Date('2026-12-25T03:00:00Z'))).toBe('2026-12-24T05:00:00.000Z');
    expect(nyDayStartIso(new Date('2026-07-04T12:00:00Z'))).toBe('2026-07-04T04:00:00.000Z');
  });

  it('shared AI client: budget_cap / disabled / kill switch stop the provider call, and the handler maps them to the paused fallback', async () => {
    for (const reason of ['cap_reached', 'disabled', 'unavailable'] as const) {
      const fetchSpy = vi.fn(async () => { throw new Error('provider must not be called'); });
      const client = createAiClient({
        fetch: fetchSpy as any,
        env: (k) => ({ XAI_API_KEY: 'test-key', AI_PI_CHAT_ENABLED: 'true' } as Record<string, string>)[k],
        budget: { reserve: async () => ({ ok: false, reason, message: reason }), settle: async () => {} },
        log: () => {},
      });
      const d = deps({ ai: (r) => client.complete(r as any) as any });
      const r = await handlePiLiveQa(USER, { question: 'Is $1,600 realistic in Bushwick?' }, d);
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(r.status).toBe(200);
      expect(r.body).toMatchObject({ source: 'fallback', message: PAUSED_MESSAGE, fallbackReason: 'budget_cap' });
    }
    const fetchSpy = vi.fn(async () => { throw new Error('provider must not be called'); });
    const killed = createAiClient({
      fetch: fetchSpy as any,
      env: (k) => ({ XAI_API_KEY: 'test-key', AI_PI_CHAT_ENABLED: 'true', AI_KILL_ALL: 'true' } as Record<string, string>)[k],
      budget: { reserve: async () => ({ ok: true, reservedMicro: 1 }), settle: async () => {} },
      log: () => {},
    });
    const r = await handlePiLiveQa(USER, { question: 'Is $1,600 realistic in Bushwick?' }, deps({ ai: (q) => killed.complete(q as any) as any }));
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(r.body).toMatchObject({ source: 'fallback', fallbackReason: 'kill_switch', message: PAUSED_MESSAGE });
  });
});

describe('Pi Phase 2: listing breakdowns', () => {
  const modelJson = JSON.stringify({
    summary: 'A private room in Bushwick for $1,600/mo.', rent: '$1,600 per month.', roomType: 'Private room in a 3-bedroom.',
    neighborhoodLogistics: 'Bushwick, near the L and M trains.', moveInAndLease: 'Available January 15 on a 12-month lease.',
    houseRules: 'Cats okay.', hostQuestions: ['Are utilities included?', 'How is the security deposit handled?'],
  });

  it('deterministic breakdown covers rent, room type, neighborhood logistics, move-in/lease, rules and 2 host questions', () => {
    const b = deterministicBreakdown(listingLogistics(listingRow));
    expect(b.rent).toContain('$1,600');
    expect(b.roomType).toContain('Private room');
    expect(b.neighborhoodLogistics).toContain('Bushwick');
    expect(b.neighborhoodLogistics).toMatch(/L, M/);
    expect(b.moveInAndLease).toContain('Jan 15, 2027');
    expect(b.hostQuestions).toHaveLength(2);
    expect(b.logisticsTable.find((r) => r.label === 'Rent')?.value).toBe('$1,600/mo');
  });

  it('generates with AI, caches by (listing_id, updated_at), and serves the cache without another AI call', async () => {
    const store = makeStore();
    const d = deps({ ai: (async () => ({ ok: true, text: modelJson, model: 'grok-4.3' })) as any }, store);
    const r1 = await handlePiListingBreakdown(USER, { listingId: LISTING }, d);
    expect(r1.body).toMatchObject({ source: 'ai', listingUpdatedAt: listingRow.updated_at });
    expect((r1.body.breakdown as any).neighborhoodLogistics).toContain('L and M');
    expect((r1.body.breakdown as any).hostQuestions).toHaveLength(2);
    expect(store.cache.has(breakdownCacheKey(LISTING, listingRow.updated_at))).toBe(true);
    const cachedJson = JSON.stringify([...store.cache.values()][0]);
    expect(cachedJson).not.toMatch(/budget|female|nurse/);

    const r2 = await handlePiListingBreakdown(USER, { listingId: LISTING }, d);
    expect(r2.body.source).toBe('cache');

    store.getListing = async () => ({ ...listingRow, updated_at: '2026-12-26T10:00:00+00:00' });
    const r3 = await handlePiListingBreakdown(USER, { listingId: LISTING }, d);
    expect(r3.body.source).toBe('ai');
  });

  it('cached breakdown is served even when live AI is paused', async () => {
    const store = makeStore();
    await store.putCachedBreakdown(LISTING, listingRow.updated_at, { ...deterministicBreakdown(listingLogistics(listingRow)), summary: 'cached' });
    const d = deps({ featureEnabled: () => false }, store);
    const r = await handlePiListingBreakdown(USER, { listingId: LISTING }, d);
    expect(r.body.source).toBe('cache');
  });

  it('paused -> instant deterministic breakdown with logistics table and fit bullets, never an error', async () => {
    const d = deps({ ai: (async () => ({ ok: false, text: '', failure: 'budget_cap' })) as any });
    const r = await handlePiListingBreakdown(USER, { listingId: LISTING }, d);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ source: 'fallback', message: PAUSED_MESSAGE, fallbackReason: 'budget_cap' });
    expect((r.body.breakdown as any).logisticsTable.length).toBeGreaterThan(3);
    expect((r.body.whyYouMatch as string[]).join(' ')).toContain('within your $1,800 budget');
  });

  it('unsafe model fields fall back to deterministic text', async () => {
    const bad = JSON.stringify({ summary: 'Perfect for young women', rent: 'Email host@example.com', hostQuestions: ['one'] });
    const d = deps({ ai: (async () => ({ ok: true, text: bad })) as any });
    const r = await handlePiListingBreakdown(USER, { listingId: LISTING }, d);
    const b = r.body.breakdown as any;
    expect(b.summary).not.toMatch(/women/);
    expect(b.rent).not.toMatch(/example/);
    expect(b.hostQuestions).toHaveLength(2);
  });

  it('validates listing id, visibility and auth', async () => {
    expect((await handlePiListingBreakdown(null, { listingId: LISTING }, deps())).status).toBe(401);
    expect((await handlePiListingBreakdown(USER, { listingId: 'nope' }, deps())).status).toBe(400);
    const d = deps({}, makeStore({ getListing: async () => ({ ...listingRow, is_paused: true }) }));
    expect((await handlePiListingBreakdown(USER, { listingId: LISTING }, d)).status).toBe(404);
  });
});

describe('Pi Phase 2: chat learning is gated on pi_chat_learning_opt_in', () => {
  it('does not store anything when opted out, stores a scrubbed note when opted in', async () => {
    const out = makeStore({ learningOptIn: async () => false });
    const r1 = await handlePiLiveQa(USER, { question: 'What should I ask before touring? email me@example.com' }, deps({}, out));
    expect(r1.body.learningStored).toBe(false);
    expect(out.notes).toHaveLength(0);

    const inn = makeStore({ learningOptIn: async () => true });
    const r2 = await handlePiLiveQa(USER, { question: 'What should I ask before touring? email me@example.com' }, deps({}, inn));
    expect(r2.body.learningStored).toBe(true);
    expect(inn.notes).toHaveLength(1);
    expect(inn.notes[0]).not.toMatch(/example\.com/);
  });
});

describe('Pi Phase 2: shared client service', () => {
  it('returns the server response on success', async () => {
    const invoke = vi.fn(async () => ({ data: { ok: true, mode: 'qa', source: 'ai', live: true, answer: 'Yes', chip: null, message: null, breakdown: null, logisticsTable: [], whyYouMatch: [] }, error: null }));
    const r = await askPiLive({ question: 'Is $1,600 realistic in Bushwick?' }, invoke as any);
    expect(r.answer).toBe('Yes');
    expect((invoke.mock.calls[0] as unknown[])[0]).toBe('pi-live-qa');
  });

  it('falls back gracefully when the function errors or the network fails', async () => {
    const r1 = await askPiLive({ question: 'x' }, (async () => ({ data: null, error: new Error('500') })) as any);
    expect(r1).toMatchObject({ source: 'fallback', live: false, message: PAUSED_MESSAGE });
    const r2 = await getPiListingBreakdown(LISTING, { budgetMax: 1500 }, (async () => { throw new Error('offline'); }) as any);
    expect(r2).toMatchObject({ source: 'fallback', message: PAUSED_MESSAGE });
  });

  it('computes the personal budget delta client-side', async () => {
    expect(computeBudgetDelta(1600, { budgetMax: 1800 })).toMatchObject({ status: 'within', deltaUsd: 200 });
    expect(computeBudgetDelta(1600, { budgetMax: 1500 })).toMatchObject({ status: 'over', deltaUsd: 100, label: '$100 over your $1,500 max' });
    expect(computeBudgetDelta(1600, { budgetNoLimit: true })).toMatchObject({ status: 'no_limit' });
    expect(computeBudgetDelta(null, { budgetMax: 1500 })).toMatchObject({ status: 'unknown' });
    const invoke = async () => ({ data: { ok: true, mode: 'listing_breakdown', source: 'ai', live: true, breakdown: deterministicBreakdown(listingLogistics(listingRow)), logisticsTable: [], whyYouMatch: [], chip: null, message: null, answer: null }, error: null });
    const r = await getPiListingBreakdown(LISTING, { budgetMax: 1500 }, invoke as any);
    expect(r.budgetDelta).toMatchObject({ status: 'over', deltaUsd: 100 });
  });
});

describe('Pi Phase 2: Edge Function wiring', () => {
  it('both functions authenticate, use the shared AI client, and never call a provider directly', () => {
    for (const f of ['pi-live-qa', 'pi-listing-breakdown']) {
      const src = fs.readFileSync(path.join(root, 'supabase/functions', f, 'index.ts'), 'utf8');
      expect(src).toContain('authenticatePiLive');
      expect(src).toContain("from '../_shared/ai.ts'");
      expect(src).not.toMatch(/api\.x\.ai|api\.anthropic\.com/);
    }
  });
});
