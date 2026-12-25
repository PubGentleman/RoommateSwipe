import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  AI_DEFAULTS,
  DEFAULT_OFF_FEATURES,
  NEVER_SEND_KEYS,
  resolveAiConfig,
  featureEnabled,
  aiVendorGateStatus,
  aiConfigured,
  buildXaiRequest,
  parseXaiResponse,
  checkPayloadAllowlist,
  findForbiddenPromptField,
  createAiClient,
  resetZdrCheckForTests,
  zdrCheckResult,
  sanitizeMessage,
} from '../supabase/functions/_shared/ai';
import {
  estimateCallMicroUsd,
  supabaseBudgetPort,
  type BudgetPort,
} from '../supabase/functions/_shared/aiBudget';
import {
  PiRefRegistry,
  piContextPayload,
  serializeFullContext,
  serializeCompactContext,
} from '../supabase/functions/_shared/pi-utils';

const REPO = process.cwd();
const FN_DIR = join(REPO, 'supabase/functions');

const makeEnv = (vars: Record<string, string | undefined>) => (k: string) => {
  const v = vars[k];
  return typeof v === 'string' && v.trim() ? v.trim() : undefined;
};

const xaiOkBody = (text: string, ticks = 27_000_000) => ({
  id: 'resp_test',
  status: 'completed',
  output: [
    { type: 'reasoning', summary: [{ type: 'summary_text', text: 'internal thought' }] },
    { type: 'message', content: [{ type: 'output_text', text }] },
  ],
  usage: {
    input_tokens: 800,
    output_tokens: 200,
    output_tokens_details: { reasoning_tokens: 150 },
    input_tokens_details: { cached_tokens: 0 },
    total_tokens: 1000,
    cost_in_usd_ticks: ticks,
  },
});

const jsonResponse = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });

const ROOMMATE_FEATURES = [
  'pi-match-insight',
  'pi-rerank-deck',
  'match-chat',
  'ai-ask-about-profile',
  'pi-auto-assemble',
] as const;

const ALL_16_FUNCTIONS = [
  'agent-pair-group',
  'ai-ask-about-profile',
  'ai-assistant',
  'ai-match-assistant',
  'ai-neighborhood-info',
  'analyze-chat-intent',
  'company-pair-group',
  'explain-match',
  'generate-daily-question',
  'match-chat',
  'neighborhood-chat',
  'pi-auto-assemble',
  'pi-host-matchmaker',
  'pi-match-insight',
  'pi-parse-preferences',
  'pi-rerank-deck',
] as const;

describe('xAI provider switch — config & wire format', () => {
  beforeEach(() => resetZdrCheckForTests());

  it('defaults to xAI grok-4.3 on both tiers with Responses API and no fallback provider', () => {
    const cfg = resolveAiConfig(makeEnv({ XAI_API_KEY: 'xai-test-key-00000000' }));
    expect(cfg.provider).toBe('xai');
    expect(cfg.baseUrl).toBe('https://api.x.ai/v1');
    expect(cfg.models.smart).toBe('grok-4.3');
    expect(cfg.models.fast).toBe('grok-4.3');
    expect(cfg.effort.smart).toBe('low');
    expect(cfg.effort.fast).toBe('low');
    expect(AI_DEFAULTS.xai.smart).toBe('grok-4.3');
    expect(AI_DEFAULTS.xai.fast).toBe('grok-4.3');

    const req = buildXaiRequest(
      cfg,
      { tier: 'fast', feature: 'pi-match-insight', system: 'Be helpful.', messages: [{ role: 'user', content: 'hi' }], maxTokens: 400, json: true },
      false,
    );
    expect(req.url).toBe('https://api.x.ai/v1/responses');
    expect(req.headers.Authorization).toBe('Bearer xai-test-key-00000000');
    const body = JSON.parse(req.body);
    expect(body.model).toBe('grok-4.3');
    expect(body.store).toBe(false);
    expect(body.reasoning).toEqual({ effort: 'low' });
    expect(body.text).toEqual({ format: { type: 'json_object' } });
    expect(body.max_output_tokens).toBe(400);
  });

  it('rejects wrong-provider models and non-https base URLs', () => {
    expect(() => resolveAiConfig(makeEnv({ AI_PROVIDER: 'xai', AI_MODEL_SMART: 'claude-sonnet-5-5' }))).toThrow();
    expect(() => resolveAiConfig(makeEnv({ AI_PROVIDER: 'anthropic', AI_MODEL_FAST: 'grok-4.3' }))).toThrow();
    expect(() => resolveAiConfig(makeEnv({ AI_PROVIDER: 'xai', AI_BASE_URL: 'http://api.x.ai/v1' }))).toThrow();
  });

  it('parses Responses API output_text, skips reasoning items, computes ticks cost, detects truncation', () => {
    const parsed = parseXaiResponse(xaiOkBody('{"summary":"Great fit"}', 27_000_000));
    expect(parsed.text).toBe('{"summary":"Great fit"}');
    expect(parsed.truncated).toBe(false);
    expect(parsed.usage.costUsd).toBeCloseTo(0.0027, 6);
    expect(parsed.usage.reasoningTokens).toBe(150);

    const cut = parseXaiResponse({
      status: 'incomplete',
      incomplete_details: { reason: 'max_output_tokens' },
      output: [{ type: 'message', content: [{ type: 'output_text', text: '{"summary":"trun' }] }],
    });
    expect(cut.truncated).toBe(true);
  });

  it('checks x-zero-data-retention once per instance and never logs the API key', async () => {
    const logs: string[] = [];
    const secret = 'xai-super-secret-value-987654321';
    const client = createAiClient({
      env: makeEnv({ XAI_API_KEY: secret }),
      budget: null,
      log: (l) => logs.push(l),
      fetch: async () => jsonResponse(xaiOkBody('{"ok":true}'), 200, { 'x-zero-data-retention': 'false' }),
    });
    const r = await client.complete({
      tier: 'fast',
      feature: 'pi-match-insight',
      system: 'sys',
      messages: [{ role: 'user', content: 'clean lifestyle question' }],
      maxTokens: 200,
      json: true,
    });
    expect(r.ok).toBe(true);
    expect(zdrCheckResult()).toEqual({ header: 'present', value: 'false' });
    expect(logs.some((l) => l.includes('"zdrCheck":true') && l.includes('"value":"false"'))).toBe(true);
    expect(logs.join('\n')).not.toContain(secret);
    expect(sanitizeMessage(`error with ${secret} and Bearer abcdefghijklmnop`, secret)).not.toContain(secret);
  });

  it('falls back cleanly with zero fetch calls when XAI_API_KEY is missing (no Anthropic fallback)', async () => {
    let calls = 0;
    const env = makeEnv({ ANTHROPIC_API_KEY: 'sk-ant-should-not-be-used' });
    expect(aiConfigured(env)).toBe(false);
    const client = createAiClient({
      env,
      budget: null,
      log: () => {},
      fetch: async () => { calls++; return jsonResponse(xaiOkBody('{}')); },
    });
    const r = await client.complete({
      tier: 'fast',
      feature: 'pi-match-insight',
      system: 'sys',
      messages: [{ role: 'user', content: 'hi' }],
      maxTokens: 200,
    });
    expect(r.ok).toBe(false);
    expect(r.failure).toBe('not_configured');
    expect(calls).toBe(0);
  });
});

describe('xAI provider switch — Dec 24 privacy rules (ZERO gender/age/birthday/occupation/zodiac to AI)', () => {
  const POISON_USER = {
    id: '00000000-0000-4000-8000-000000000001',
    first_name: 'SecretFirst',
    last_name: 'SecretLast',
    display_name: 'SecretDisplay',
    email: 'secret@example.invalid',
    phone: '555-123-4567',
    gender: 'woman',
    age: 28,
    birthday: '1998-05-14',
    birthdate: '1998-05-14',
    date_of_birth: '1998-05-14',
    zodiac_sign: 'Taurus',
    bio: 'SECRET BIO TEXT',
    religion: 'Jedi',
    race: 'Martian',
  };
  const POISON_PROFILE = {
    user_id: '00000000-0000-4000-8000-000000000001',
    sleep_schedule: 'early_bird',
    cleanliness: 4,
    noise_tolerance: 2,
    budget_max: 2000,
    preferred_neighborhoods: ['Astoria'],
    gender: 'woman',
    household_gender_preference: 'female_only',
    gender_filter_opt_in: true,
    gender_composition: 'all_women',
    occupation: 'SECRET_OCCUPATION',
    what_i_do: 'SECRET_WHAT_I_DO',
    zodiac_sign: 'Taurus',
    ideal_roommate_text: 'SECRET_IDEAL_ROOMMATE_TEXT',
    income: 150000,
  };

  it('piContextPayload / serializeFullContext / serializeCompactContext strip every sensitive field', () => {
    const reg = new PiRefRegistry('c');
    const payload = piContextPayload(reg, POISON_USER, POISON_PROFILE);
    const full = serializeFullContext(POISON_USER, POISON_PROFILE, 'USER A', new PiRefRegistry('a'));
    const compact = serializeCompactContext(POISON_USER.id, POISON_USER, POISON_PROFILE, 88, new PiRefRegistry('b'));
    const joined = JSON.stringify(payload) + '\n' + full + '\n' + compact;

    for (const forbidden of [
      'SecretFirst', 'SecretLast', 'SecretDisplay', 'secret@example.invalid', '555-123-4567',
      'woman', 'female_only', 'all_women', '1998-05-14', '28', 'Taurus',
      'SECRET_OCCUPATION', 'SECRET_WHAT_I_DO', 'SECRET BIO TEXT', 'SECRET_IDEAL_ROOMMATE_TEXT',
      'Jedi', 'Martian', '150000', POISON_USER.id,
    ]) {
      expect(joined, `leaked: ${forbidden}`).not.toContain(forbidden);
    }
    expect(checkPayloadAllowlist({ profile: [payload] })).toBeNull();
  });

  it('rejects gender, gender_preference, age, birthday, occupation, what_i_do, and zodiac_sign in EVERY payload including roommate matching', () => {
    const forbiddenFields: Array<[string, unknown]> = [
      ['gender', 'woman'],
      ['gender_preference', 'female_only'],
      ['gender_composition', 'all_women'],
      ['sex', 'female'],
      ['age', 28],
      ['birthday', '1998-05-14'],
      ['birthdate', '1998-05-14'],
      ['date_of_birth', '1998-05-14'],
      ['dob', '1998-05-14'],
      ['occupation', 'engineer'],
      ['job', 'engineer'],
      ['what_i_do', 'software'],
      ['zodiac', 'Taurus'],
      ['zodiac_sign', 'Taurus'],
      ['star_sign', 'Taurus'],
      ['sign', 'Taurus'],
    ];
    for (const [k, v] of forbiddenFields) {
      expect(NEVER_SEND_KEYS).toContain(k);
      expect(checkPayloadAllowlist({ [k]: v })).toEqual({ key: k, why: 'never_send' });
    }
  });

  it('blocks labelled gender/age/birthday/occupation/what_i_do/zodiac in ALL 5 roommate features with 0 fetch calls', async () => {
    let calls = 0;
    const client = createAiClient({
      env: makeEnv({ XAI_API_KEY: 'xai-test-key-00000000', AI_PI_CHAT_ENABLED: 'true', AI_FEATURE_PI_RERANK_DECK_ENABLED: 'true', AI_FEATURE_PI_AUTO_ASSEMBLE_ENABLED: 'true' }),
      budget: null,
      log: () => {},
      fetch: async () => { calls++; return jsonResponse(xaiOkBody('{}')); },
    });

    const badLines = [
      '- gender: woman',
      '- gender_preference: female_only',
      '- age: 28',
      '- birthday: 1998-05-14',
      '- occupation: nurse',
      '- what_i_do: software',
      '- zodiac_sign: Leo',
      '- plan: pro',
    ];

    for (const feature of ROOMMATE_FEATURES) {
      for (const line of badLines) {
        const res = await client.complete({
          tier: 'fast',
          feature,
          system: 'Match roommates.',
          messages: [{ role: 'user', content: `Profile:\n${line}` }],
          maxTokens: 200,
        });
        expect(res.ok, `${feature} should reject ${line}`).toBe(false);
        expect(res.failure, `${feature} failure for ${line}`).toBe('payload_rejected');
      }
    }
    expect(calls).toBe(0);
    expect(findForbiddenPromptField({ system: '', messages: [{ role: 'user', content: '- Plan: standard' }] })).toBeNull();
  });
});

describe('xAI provider switch — budget cap, kill switch, vendor gate & feature flags', () => {
  it('fails closed with 0 provider calls when budget_cap is reached, disabled, or RPC errors', async () => {
    for (const decision of [
      { ok: false as const, reason: 'cap_reached' as const, spentMicro: 3_000_000, capMicro: 3_000_000, message: 'daily AI spend cap reached' },
      { ok: false as const, reason: 'disabled' as const, message: 'AI is switched off in ai_runtime_config' },
      { ok: false as const, reason: 'unavailable' as const, message: 'budget check failed (rpc error)' },
    ]) {
      let providerCalls = 0;
      let settled = 0;
      const budget: BudgetPort = {
        async reserve() { return decision; },
        async settle() { settled++; },
      };
      const client = createAiClient({
        env: makeEnv({ XAI_API_KEY: 'xai-test-key-00000000' }),
        budget,
        log: () => {},
        fetch: async () => { providerCalls++; return jsonResponse(xaiOkBody('{"ok":true}')); },
      });
      const r = await client.complete({
        tier: 'fast',
        feature: 'pi-match-insight',
        system: 'sys',
        messages: [{ role: 'user', content: 'lifestyle compatibility' }],
        maxTokens: 200,
      });
      expect(r.ok).toBe(false);
      expect(r.failure).toBe('budget_cap');
      expect(providerCalls).toBe(0);
      expect(settled).toBe(0);
    }
  });

  it('supabaseBudgetPort fails closed when RPC returns HTTP 500 and settles exact micro-USD on success', async () => {
    const portFail = supabaseBudgetPort(
      makeEnv({ SUPABASE_URL: 'https://proj.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'svc-test' }),
      async () => ({ ok: false, status: 500, async json() { return {}; } }),
    )!;
    const denied = await portFail.reserve('pi-match-insight', 5000);
    expect(denied.ok).toBe(false);
    if (!denied.ok) expect(denied.reason).toBe('unavailable');

    const rpcs: Array<{ url: string; body: any }> = [];
    const client = createAiClient({
      env: makeEnv({ XAI_API_KEY: 'xai-test-key-00000000', SUPABASE_URL: 'https://proj.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'svc-test' }),
      log: () => {},
      fetch: async (input, init) => {
        const url = String(input);
        if (url.includes('/rest/v1/rpc/')) {
          rpcs.push({ url, body: JSON.parse(String(init?.body || '{}')) });
          if (url.endsWith('/ai_budget_reserve')) {
            return jsonResponse({ ok: true, reason: null, spent_micro: 5000, cap_micro: 3_000_000 });
          }
          return new Response('', { status: 204 });
        }
        return jsonResponse(xaiOkBody('{"ok":true}', 27_000_000));
      },
    });
    const r = await client.complete({
      tier: 'fast',
      feature: 'pi-match-insight',
      system: 'sys',
      messages: [{ role: 'user', content: 'clean prompt' }],
      maxTokens: 300,
      json: true,
    });
    expect(r.ok).toBe(true);
    expect(rpcs).toHaveLength(2);
    expect(rpcs[0].url).toContain('/rpc/ai_budget_reserve');
    expect(rpcs[0].body.p_feature).toBe('pi-match-insight');
    expect(rpcs[0].body.p_est_micro).toBe(estimateCallMicroUsd([1.25, 2.5], 15, 300));
    expect(rpcs[1].url).toContain('/rpc/ai_budget_settle');
    expect(rpcs[1].body.p_actual_micro).toBe(2700);
    expect(rpcs[1].body.p_ok).toBe(true);
  });

  it('AI_KILL_ALL=true stops calls before budget RPC and provider', async () => {
    let providerCalls = 0;
    let budgetCalls = 0;
    const budget: BudgetPort = {
      async reserve() { budgetCalls++; return { ok: true, reservedMicro: 100 }; },
      async settle() { budgetCalls++; },
    };
    const client = createAiClient({
      env: makeEnv({ XAI_API_KEY: 'xai-test-key-00000000', AI_KILL_ALL: 'true' }),
      budget,
      log: () => {},
      fetch: async () => { providerCalls++; return jsonResponse(xaiOkBody('{}')); },
    });
    const r = await client.complete({
      tier: 'fast',
      feature: 'pi-match-insight',
      messages: [{ role: 'user', content: 'hi' }],
      maxTokens: 100,
    });
    expect(r.ok).toBe(false);
    expect(r.failure).toBe('kill_switch');
    expect(providerCalls).toBe(0);
    expect(budgetCalls).toBe(0);
  });

  it('enforces AI_ENFORCE_VENDOR_GATE when set and gates default-OFF features properly', async () => {
    const gateStatus = aiVendorGateStatus(makeEnv({ AI_ENFORCE_VENDOR_GATE: 'true', AI_VENDOR_ZDR_CONFIRMED: 'false' }));
    expect(gateStatus.enforced).toBe(true);
    expect(gateStatus.ok).toBe(false);
    expect(gateStatus.missing).toContain('AI_VENDOR_ZDR_CONFIRMED');

    for (const f of ['pi-host-matchmaker', 'ai-neighborhood-info', 'neighborhood-chat', 'agent-pair-group', 'company-pair-group', 'pi-rerank-deck', 'pi-auto-assemble', 'explain-match', 'pi-parse-preferences', 'match-chat', 'ai-match-assistant', 'ai-assistant']) {
      expect(DEFAULT_OFF_FEATURES).toContain(f);
      expect(featureEnabled(f, makeEnv({}))).toBe(false);
    }
    expect(featureEnabled('match-chat', makeEnv({ AI_PI_CHAT_ENABLED: 'true' }))).toBe(true);
    expect(featureEnabled('ai-assistant', makeEnv({ AI_PI_CHAT_ENABLED: 'true' }))).toBe(true);
    expect(featureEnabled('ai-match-assistant', makeEnv({ AI_PI_CHAT_ENABLED: 'true' }))).toBe(true);
    expect(featureEnabled('match-chat', makeEnv({ AI_PI_CHAT_ENABLED: 'true', AI_FEATURE_MATCH_CHAT_ENABLED: 'false' }))).toBe(false);
  });

  it('streams Responses API SSE deltas and settles budget', async () => {
    const sse = [
      'data: {"type":"response.output_text.delta","delta":"Hello "}',
      'data: {"type":"response.output_text.delta","delta":"roommate"}',
      `data: ${JSON.stringify({ type: 'response.completed', response: xaiOkBody('Hello roommate', 15_000_000) })}`,
      'data: [DONE]',
      '',
    ].join('\n\n');
    const deltas: string[] = [];
    let settledMicro = -1;
    const client = createAiClient({
      env: makeEnv({ XAI_API_KEY: 'xai-test-key-00000000', AI_PI_CHAT_ENABLED: 'true' }),
      budget: {
        async reserve() { return { ok: true, reservedMicro: 5000 }; },
        async settle(_f, _e, actual) { settledMicro = actual; },
      },
      log: () => {},
      fetch: async () => new Response(sse, { status: 200, headers: { 'content-type': 'text/event-stream' } }),
    });
    const r = await client.streamText(
      { tier: 'fast', feature: 'ai-assistant', system: 'sys', messages: [{ role: 'user', content: 'hi' }], maxTokens: 300 },
      (d) => { deltas.push(d); },
    );
    expect(r.ok).toBe(true);
    expect(deltas.join('')).toBe('Hello roommate');
    expect(settledMicro).toBe(1500);
  });
});

describe('xAI provider switch — static repo invariants across all 16 Edge Functions', () => {
  it('removes _shared/models.ts and roommateGenderPairs.ts and routes all 16 functions through _shared/ai.ts', () => {
    expect(existsSync(join(FN_DIR, '_shared/models.ts'))).toBe(false);
    expect(existsSync(join(FN_DIR, '_shared/matching/roommateGenderPairs.ts'))).toBe(false);

    for (const fn of ALL_16_FUNCTIONS) {
      const src = readFileSync(join(FN_DIR, fn, 'index.ts'), 'utf8');
      expect(src, `${fn} must import _shared/ai.ts`).toContain('../_shared/ai.ts');
      expect(src, `${fn} must not reference ANTHROPIC_API_KEY`).not.toContain('ANTHROPIC_API_KEY');
      expect(src, `${fn} must not call api.anthropic.com`).not.toContain('api.anthropic.com');
      expect(src, `${fn} must not import Anthropic SDK`).not.toContain('@anthropic-ai/sdk');
      expect(src, `${fn} must not import _shared/models`).not.toContain('_shared/models');
      expect(src, `${fn} must not call api.x.ai directly`).not.toContain('api.x.ai');
      expect(src, `${fn} must not bypass roommateGender`).not.toMatch(/roommateGender|roommate-matching/i);
    }

    // Also verify zero Node-only imports in the shared AI modules.
    for (const f of ['_shared/ai.ts', '_shared/aiBudget.ts', '_shared/pi-utils.ts']) {
      const src = readFileSync(join(FN_DIR, f), 'utf8');
      expect(src, `${f} must stay Deno-compatible`).not.toMatch(/from\s+['"](node:|fs|path|crypto|http|https|os|util|stream|buffer)['"]|\brequire\(/);
    }

    // Check Pass 13/14 and T-PAID invariants preserved.
    const aiMatch = readFileSync(join(FN_DIR, 'ai-match-assistant/index.ts'), 'utf8');
    expect(aiMatch).toContain('parseModelJsonObject');
    expect(aiMatch).toContain("const promptPlan = 'standard'");

    const aiAsst = readFileSync(join(FN_DIR, 'ai-assistant/index.ts'), 'utf8');
    expect(aiAsst).toContain("const promptPlan = 'standard'");

    const autoAsm = readFileSync(join(FN_DIR, 'pi-auto-assemble/index.ts'), 'utf8');
    expect(autoAsm).toContain('GENDER_PREFERENCES_ENABLED');
    expect(autoAsm).toContain('m.profileData');

    // No function dir accidentally still imports _shared/models.ts.
    const dirs = readdirSync(FN_DIR).filter((d) => existsSync(join(FN_DIR, d, 'index.ts')));
    for (const d of dirs) {
      const src = readFileSync(join(FN_DIR, d, 'index.ts'), 'utf8');
      expect(src, `${d} still references _shared/models`).not.toContain('_shared/models');
    }
  });
});
