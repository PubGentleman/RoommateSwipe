/**
 * The ONE place the Edge Functions talk to an AI provider.
 *
 * Callers pass a TIER ('smart' = what used to be Sonnet, 'fast' = what used to be Haiku), the system prompt, the messages and a
 * token budget. This file owns everything provider specific: base URL, key, model id, request shape, response parsing (empty,
 * thinking-only and truncated replies included), streaming, timeouts, retries, error handling and secret-free logging.
 * No other file may call api.x.ai or api.anthropic.com or import an AI SDK (tests/aiClient.test.ts enforces that).
 * Prompts are passed through byte for byte: this file never edits, wraps or appends to a system prompt or a message.
 *
 * Config (Supabase Edge Function secrets, read on every call so a changed secret applies on the next function start):
 *   AI_PROVIDER                   'xai' (default) | 'anthropic' (rollback / eval adapter only)
 *   AI_BASE_URL                   default https://api.x.ai/v1 (xai) or https://api.anthropic.com/v1 (anthropic); must be https
 *   XAI_API_KEY                   key for provider xai          ANTHROPIC_API_KEY  key for provider anthropic (optional otherwise)
 *   AI_MODEL_SMART, AI_MODEL_FAST model id per tier for the ACTIVE provider (defaults below). With provider anthropic the legacy
 *                                 names AI_SONNET_MODEL / PI_SONNET_MODEL / AI_HAIKU_MODEL are still read; with xai they are ignored.
 *   AI_REASONING_EFFORT_SMART / _FAST   xai only: none|low|medium|high|xhigh, default low. 'none' is accepted only by grok-4.3*.
 *   AI_JSON_MODE                  'off' disables the provider JSON mode that JSON callers request (xai text.format json_object)
 *   AI_TIMEOUT_MS (default 30000), AI_STREAM_TIMEOUT_MS (default 60000), AI_MAX_RETRIES (default 1), AI_LOG ('off' silences log lines)
 *   AI_KILL_ALL                   'true' = zero provider calls from every function (result.failure 'kill_switch'; callers use their non-AI path)
 *   AI_FEATURE_<NAME>_ENABLED     'false' stops one feature (NAME = feature id upper-cased, '-' -> '_'); 'true' turns on a default-OFF one (see DEFAULT_OFF_FEATURES)
 *   AI_DEFAULT_OFF_ALL            'true' = every feature default OFF until its own flag is 'true' (staging posture)
 *   AI_ENFORCE_VENDOR_GATE        'true' = refuse every call until the four AI_VENDOR_*_CONFIRMED vars are 'true' (Legal L8; off by default, see aiVendorGateStatus)
 *   AI_FALLBACK_PROVIDER          'anthropic' | 'xai' | 'none' (default none). Used once, after the primary failed; key ANTHROPIC_API_KEY / XAI_API_KEY,
 *                                 models AI_FALLBACK_MODEL_SMART / _FAST (defaults of that provider), base URL AI_FALLBACK_BASE_URL (optional)
 * Zero-data-retention check (Legal, Dec 7 2026): the FIRST successful xAI response a function instance receives is checked for the `x-zero-data-retention`
 * response header, once per instance. One log line `{ai:true, zdrCheck:true, header:'present'|'absent', value}` records the result (the header's value, never the key,
 * never the prompt). The check only logs: it never blocks a call. Absent means the team's ZDR switch is probably not on: tell Errol / Legal.
 * Failure handling, all here: empty / truncated / invalid-JSON reply -> ONE retry on the same provider (double token cap, effort 'low');
 * any hard failure or a second soft failure -> the fallback provider once -> result.ok=false with result.failure set, and the CALLER
 * uses its non-AI path. At most 3 provider calls per request. Streams fall back only before the first delta.
 *
 * xAI wire format: Responses API, POST {base}/responses (Chat Completions is documented as deprecated), store:false.
 * Docs checked 2026-12-02: docs.x.ai/docs/models, /docs/api-reference, /docs/guides/streaming-response, /structured-outputs,
 * /reasoning, /developers/models/grok-4.7, /grok-4.3, /developers/faq/security. See fixes/ai-provider-xai-LOCAL.md.
 * Anthropic wire format (adapter only): the Messages API as the functions used it before (header anthropic-version 2023-06-01),
 * plus the Sonnet 5.5 fixes: read the first text block, thinking {type:'between_tools'} for claude-sonnet-5-5*, detect max_tokens.
 */
declare const Deno: any;

export type AiTier = 'smart' | 'fast';
export type AiProvider = 'xai' | 'anthropic';
export type AiMessage = { role: 'user' | 'assistant'; content: string };
export type AiRequest = {
  tier: AiTier;
  /** Function / feature name, for log lines only. */
  feature: string;
  system?: string;
  messages: AiMessage[];
  maxTokens: number;
  /** The caller expects ONE JSON object back (turns on the provider JSON mode; an unparsable reply is a soft failure, retried once). */
  json?: boolean;
  timeoutMs?: number;
  /**
   * Optional structured facts the prompt was built from. When given, every key (any depth) is checked against the never-send list
   * (age, birthday, gender, zodiac, occupation, names, plan, boost, fee ...) and against the ALLOWLIST of lifestyle / structural keys BEFORE any call;
   * a hit fails with 'payload_rejected'. Independently of this field, every request's system prompt and messages are scanned for labelled person fields (see findForbiddenPromptField).
   */
  payload?: unknown;
  /** Optional per-request reasoning effort override (xAI only, e.g. 'none' for grok-4.3). */
  reasoningEffort?: 'none' | 'low' | 'medium' | 'high';
  /** HARD fail-closed ZDR: requires provider xai, disables fallback, and aborts/discards any response lacking x-zero-data-retention. */
  requireZdrHeader?: boolean;
  /** Never fall back to another AI provider for this call. */
  disableFallback?: boolean;
};
export type AiUsage = { inputTokens: number; outputTokens: number; reasoningTokens: number; cachedInputTokens: number; totalTokens: number; costUsd: number | null };
export type AiErrorKind = 'not_configured' | 'config' | 'http' | 'timeout' | 'network' | 'provider';
export type AiFailure =
  | 'empty' | 'truncated' | 'invalid_json' | 'timeout' | 'rate_limited' | 'provider_4xx' | 'provider_5xx' | 'network'
  | 'config' | 'not_configured' | 'kill_switch' | 'feature_disabled' | 'vendor_gate' | 'payload_rejected'
  /** The daily spend cap is reached (or AI is switched off in ai_runtime_config, or the budget check could not be made): no provider call was made; use the non-AI path. */
  | 'budget_cap'
  /** requireZdrHeader was set and the xAI response lacked a valid x-zero-data-retention header (fail-closed abort). */
  | 'zdr_missing';
export type AiError = { kind: AiErrorKind; message: string; status?: number };
export type AiResult = {
  ok: boolean;
  text: string;
  /** The model stopped because it hit the output limit: text (if any) is cut off and is not valid JSON. */
  truncated: boolean;
  provider: AiProvider;
  model: string;
  usage: AiUsage;
  latencyMs: number;
  attempts: number;
  error?: AiError;
  /** Set whenever ok is false: why the caller must use its non-AI path. */
  failure?: AiFailure;
  usedFallbackProvider?: boolean;
};

export const AI_DEFAULTS = {
  xai: { baseUrl: 'https://api.x.ai/v1', smart: 'grok-4.3', fast: 'grok-4.3', effort: 'low' },
  anthropic: { baseUrl: 'https://api.anthropic.com/v1', smart: 'claude-sonnet-5-5', fast: 'claude-haiku-4-5-20251001' },
} as const;
export const ANTHROPIC_VERSION = '2023-06-01';
/** USD per 1M tokens: [input, output] (output includes reasoning). Checked Dec 2 2026 against docs.x.ai. An unknown model is priced high so it burns the daily cap faster, never slower. */
const PRICE_PER_M: Array<[RegExp, readonly [number, number]]> = [
  [/^grok-4\.3(?![0-9])/, [1.25, 2.5]],
  [/^grok-4\.[67](?![0-9])/, [2.0, 6.0]],
];
export const priceForModel = (model: string): readonly [number, number] => PRICE_PER_M.find(([re]) => re.test(model))?.[1] ?? [10, 50];
const XAI_TICKS_PER_USD = 1e10; // docs: usage.cost_in_usd_ticks, 10,000,000,000 ticks per dollar

import { estimateCallMicroUsd, supabaseBudgetPort, type BudgetPort } from './aiBudget.ts';

type Env = (key: string) => string | undefined;
const defaultEnv: Env = (k) => {
  const v = typeof Deno !== 'undefined' ? Deno.env.get(k) : (globalThis as any).process?.env?.[k];
  return typeof v === 'string' && v.trim() ? v.trim() : undefined;
};

export type AiConfig = {
  provider: AiProvider;
  baseUrl: string;
  apiKey: string | undefined;
  keyName: string;
  models: Record<AiTier, string>;
  effort: Record<AiTier, string>;
  jsonMode: boolean;
  timeoutMs: number;
  streamTimeoutMs: number;
  maxRetries: number;
  log: boolean;
  killAll: boolean;
};

class AiConfigError extends Error {}

const intEnv = (env: Env, k: string, dflt: number, min: number, max: number): number => {
  const n = Number(env(k));
  return Number.isFinite(n) && n >= min && n <= max ? Math.floor(n) : dflt;
};

/** Reads and validates the env. Throws AiConfigError on a bad provider, a non-https base URL or a model of the wrong provider. */
export function resolveAiConfig(env: Env = defaultEnv, which: 'primary' | 'fallback' = 'primary'): AiConfig {
  const fb = which === 'fallback';
  const rawProvider = ((fb ? env('AI_FALLBACK_PROVIDER') : env('AI_PROVIDER')) || (fb ? 'none' : 'xai')).toLowerCase();
  if (rawProvider !== 'xai' && rawProvider !== 'anthropic') throw new AiConfigError(`${fb ? 'AI_FALLBACK_PROVIDER' : 'AI_PROVIDER'} must be xai or anthropic, got "${rawProvider.slice(0, 20)}"`);
  const provider: AiProvider = rawProvider;
  const baseUrl = ((fb ? env('AI_FALLBACK_BASE_URL') : env('AI_BASE_URL')) || AI_DEFAULTS[provider].baseUrl).replace(/\/+$/, '');
  if (!/^https:\/\//i.test(baseUrl) && !/^http:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(baseUrl)) throw new AiConfigError('AI_BASE_URL must start with https://');
  const d = AI_DEFAULTS[provider];
  const legacy = (a: string, b?: string) => (provider === 'anthropic' ? env(a) || (b ? env(b) : undefined) : undefined);
  const models = {
    smart: env(fb ? 'AI_FALLBACK_MODEL_SMART' : 'AI_MODEL_SMART') || legacy('AI_SONNET_MODEL', 'PI_SONNET_MODEL') || d.smart,
    fast: env(fb ? 'AI_FALLBACK_MODEL_FAST' : 'AI_MODEL_FAST') || legacy('AI_HAIKU_MODEL') || d.fast,
  };
  for (const m of Object.values(models)) {
    if (provider === 'xai' && /^claude/i.test(m)) throw new AiConfigError(`model "${m.slice(0, 40)}" is not an xAI model (AI_PROVIDER=xai)`);
    if (provider === 'anthropic' && /^grok/i.test(m)) throw new AiConfigError(`model "${m.slice(0, 40)}" is not an Anthropic model (AI_PROVIDER=anthropic)`);
  }
  const eff = (k: string) => {
    const v = (env(k) || AI_DEFAULTS.xai.effort).toLowerCase();
    return ['none', 'low', 'medium', 'high', 'xhigh'].includes(v) ? v : AI_DEFAULTS.xai.effort;
  };
  const keyName = provider === 'xai' ? 'XAI_API_KEY' : 'ANTHROPIC_API_KEY';
  return {
    provider, baseUrl, keyName, apiKey: env(keyName), models,
    effort: { smart: eff('AI_REASONING_EFFORT_SMART'), fast: eff('AI_REASONING_EFFORT_FAST') },
    jsonMode: (env('AI_JSON_MODE') || 'on').toLowerCase() !== 'off',
    timeoutMs: intEnv(env, 'AI_TIMEOUT_MS', 30000, 1000, 140000),
    streamTimeoutMs: intEnv(env, 'AI_STREAM_TIMEOUT_MS', 60000, 1000, 140000),
    maxRetries: intEnv(env, 'AI_MAX_RETRIES', 1, 0, 3),
    log: (env('AI_LOG') || 'on').toLowerCase() !== 'off',
    killAll: ['true', '1', 'yes', 'on'].includes((env('AI_KILL_ALL') || '').toLowerCase()),
  };
}

/** Env name of a feature's switch: 'pi-match-insight' -> AI_FEATURE_PI_MATCH_INSIGHT_ENABLED. */
export const featureFlagName = (feature: string) => `AI_FEATURE_${feature.toUpperCase().replace(/[^A-Z0-9]+/g, '_')}_ENABLED`;

/**
 * Features whose MODEL use is OFF unless their flag is explicitly turned on (default OFF; staging only until Elon/Errol say go).
 *  - Legal verdict NOT OK (L6/L7): the host matchmaker and the neighborhood AI functions stay off as written; a flag alone does not make them lawful.
 *  - Autobot steps C, D, E and the re-rank / group items G, H: explanations polish, preference parser, Pi chat, deck re-rank, auto-assemble.
 * Every other feature keeps its current default (ON) so the provider switch alone changes nothing; set AI_DEFAULT_OFF_ALL=true to make EVERY feature
 * default OFF (each then needs its own AI_FEATURE_<NAME>_ENABLED=true). With a feature off, callers use their non-AI path.
 */
export const DEFAULT_OFF_FEATURES: readonly string[] = [
  'pi-host-matchmaker', 'ai-neighborhood-info', 'neighborhood-chat', 'agent-pair-group', 'company-pair-group', // Legal: not OK as written / contain blocked fields
  'pi-rerank-deck', 'pi-auto-assemble', // plan G / H: stay off
  'explain-match', 'pi-parse-preferences', 'match-chat', 'ai-match-assistant', 'ai-assistant', // plan C / D / E
  'pi-live-qa', 'pi-listing-breakdown', // Pi Phase 2 (Dec 25 2026): live Q&A + listing breakdowns, ON only with AI_PI_CHAT_ENABLED=true
];

/** Plan-document names for the same switches (Autobot plan). Either name works; an explicit false/true in either wins, false first. */
export const FEATURE_FLAG_ALIASES: Readonly<Record<string, readonly string[]>> = {
  'explain-match': ['AI_EXPLAIN_MATCH_ENABLED'],
  'pi-parse-preferences': ['AI_PARSE_PREFS_ENABLED'],
  'match-chat': ['AI_PI_CHAT_ENABLED'],
  'ai-match-assistant': ['AI_PI_CHAT_ENABLED'],
  'ai-assistant': ['AI_PI_CHAT_ENABLED'],
  'pi-live-qa': ['AI_PI_CHAT_ENABLED'],
  'pi-listing-breakdown': ['AI_PI_CHAT_ENABLED'],
};

const TRUE_WORDS = ['true', '1', 'yes', 'on'];
const FALSE_WORDS = ['false', '0', 'off', 'no'];
export function featureEnabled(feature: string, env: Env = defaultEnv): boolean {
  const names = [featureFlagName(feature), ...(FEATURE_FLAG_ALIASES[feature] ?? [])];
  const vals = names.map((n) => (env(n) || '').toLowerCase());
  if (vals.some((v) => FALSE_WORDS.includes(v))) return false; // an explicit off always wins
  if (vals.some((v) => TRUE_WORDS.includes(v))) return true;
  const defaultOff = DEFAULT_OFF_FEATURES.includes(feature) || TRUE_WORDS.includes((env('AI_DEFAULT_OFF_ALL') || '').toLowerCase());
  return !defaultOff;
}

export type VendorGateStatus = { ok: boolean; enforced: boolean; missing: string[] };
/**
 * Legal L8 gate (documented, NOT enabled): before any REAL user data goes to a vendor, someone must confirm (1) zero data retention is on for the xAI team,
 * (2) the privacy notice names the AI provider, (3) no free credits / data-sharing program that grants training rights was accepted, (4) no vendor feedback
 * or partner program is used. Each is a plain env confirmation set by Errol AFTER he has done it (AI_VENDOR_ZDR_CONFIRMED, AI_VENDOR_PRIVACY_NOTICE_NAMES_PROVIDER,
 * AI_VENDOR_NO_TRAINING_CREDITS_CONFIRMED, AI_VENDOR_NO_FEEDBACK_PROGRAMS_CONFIRMED = 'true'). The check only BLOCKS calls when AI_ENFORCE_VENDOR_GATE=true,
 * which is off by default; turn it on together with the production switch so no call can leave before the confirmations exist.
 */
export const VENDOR_GATE_VARS = ['AI_VENDOR_ZDR_CONFIRMED', 'AI_VENDOR_PRIVACY_NOTICE_NAMES_PROVIDER', 'AI_VENDOR_NO_TRAINING_CREDITS_CONFIRMED', 'AI_VENDOR_NO_FEEDBACK_PROGRAMS_CONFIRMED'] as const;
export function aiVendorGateStatus(env: Env = defaultEnv): VendorGateStatus {
  const missing = VENDOR_GATE_VARS.filter((k) => !TRUE_WORDS.includes((env(k) || '').toLowerCase()));
  return { ok: missing.length === 0, enforced: TRUE_WORDS.includes((env('AI_ENFORCE_VENDOR_GATE') || '').toLowerCase()), missing: [...missing] };
}

/** Keys that must never reach a model (Legal / Autobot S0 rules): protected traits, identity, and paid status (T-PAID). */
export const NEVER_SEND_KEYS = [
  'age', 'birthday', 'birthdate', 'date_of_birth', 'dob', 'gender', 'gender_preference', 'gender_composition', 'sex', 'zodiac', 'zodiac_sign', 'star_sign', 'sign',
  'occupation', 'job', 'job_title', 'what_i_do', 'name', 'first_name', 'last_name', 'full_name', 'display_name', 'email', 'phone',
  'religion', 'race', 'ethnicity', 'national_origin', 'disability', 'marital_status', 'family_status', 'sexual_orientation',
  'cultural_openness', 'income', 'source_of_income', 'ideal_roommate_text', 'bio', 'hard_nos', 'apartment_search_type',
  'plan', 'plan_tier', 'tier', 'boost', 'boosted', 'is_boosted', 'fee', 'fees', 'sponsored', 'is_sponsored', 'subscription', 'paid',
  'verified_paid', 'badge', 'badges', 'photo', 'photos', 'avatar_url', 'user_id', 'id',
] as const;
const NEVER_SEND = new Set<string>(NEVER_SEND_KEYS);


/** First forbidden key found anywhere in a structured payload (case-insensitive, any depth), or null. */
export function findForbiddenPayloadKey(payload: unknown, depth = 0): string | null {
  if (payload === null || typeof payload !== 'object' || depth > 8) return null;
  if (Array.isArray(payload)) {
    for (const v of payload) { const hit = findForbiddenPayloadKey(v, depth + 1); if (hit) return hit; }
    return null;
  }
  for (const [k, v] of Object.entries(payload as Record<string, unknown>)) {
    if (NEVER_SEND.has(k.toLowerCase())) return k;
    const hit = findForbiddenPayloadKey(v, depth + 1);
    if (hit) return hit;
  }
  return null;
}

/**
 * ALLOWLIST for structured `payload` objects: lifestyle / logistics keys and a few structural ones only. A key that is not here is rejected
 * (not just the NEVER_SEND ones), so a new field cannot reach a model until someone adds it here on purpose (and Legal agrees).
 * Pseudonymous reference keys (c1, me, m2, g3 ...) are allowed by ALLOWED_PAYLOAD_REF.
 */
export const ALLOWED_PAYLOAD_KEYS = [
  // lifestyle and logistics (Autobot S0 allowlist)
  'sleep_schedule', 'cleanliness', 'noise_tolerance', 'noise', 'guests', 'guest_policy', 'smoking', 'drinking', 'pets', 'pet_type',
  'budget', 'budget_min', 'budget_max', 'budget_band', 'rent', 'price', 'neighborhood', 'neighborhoods', 'preferred_neighborhoods', 'move_in_date', 'move_in', 'room_type',
  'work_hours', 'work_schedule', 'wfh_days', 'home_during_day', 'quiet_hours', 'kitchen', 'shared_expenses', 'cooking', 'commute_minutes',
  'interests', 'dealbreakers', 'tags', 'lifestyle', 'household', 'habits',
  // structural: scores, factors and reasons the deterministic scorer wrote
  'sleep', 'move_in_window', 'household_habits', 'concern', 'score', 'scores', 'total', 'confidence', 'factors', 'factor', 'breakdown', 'label', 'value', 'values', 'weight', 'reason', 'reasons', 'concerns',
  'headline', 'top_reasons', 'compatibility', 'compatibility_score', 'dealbreaker', 'dimension', 'dimensions', 'status', 'rank', 'ref', 'refs', 'candidates', 'profile', 'me', 'other', 'a', 'b', 'schema', 'text',
] as const;
const ALLOWED_PAYLOAD = new Set<string>(ALLOWED_PAYLOAD_KEYS);
export const ALLOWED_PAYLOAD_REF = /^(c|me|m|g|p|r|u)\d{0,3}$/;

/** First key (any depth) that is on the never-send list OR simply not on the allowlist, as { key, why }; null when the payload is clean. */
export function checkPayloadAllowlist(payload: unknown, depth = 0): { key: string; why: 'never_send' | 'not_allowed' } | null {
  if (payload === null || typeof payload !== 'object' || depth > 8) return null;
  if (Array.isArray(payload)) {
    for (const v of payload) { const hit = checkPayloadAllowlist(v, depth + 1); if (hit) return hit; }
    return null;
  }
  for (const [k, v] of Object.entries(payload as Record<string, unknown>)) {
    const lk = k.toLowerCase();
    if (NEVER_SEND.has(lk)) return { key: k, why: 'never_send' };
    if (!ALLOWED_PAYLOAD.has(lk) && !ALLOWED_PAYLOAD_REF.test(lk)) return { key: k, why: 'not_allowed' };
    const hit = checkPayloadAllowlist(v, depth + 1);
    if (hit) return hit;
  }
  return null;
}

/**
 * PROMPT GUARD. Every request is scanned (system prompt and every message) for a labelled person field that must never be sent:
 * "Age: 28", "- Occupation: nurse", "Gender: ...", "| Bio: ...", or a JSON key such as "age": 28. It is not opt-in: the client always runs it, so a call site
 * cannot forget. Only the LABEL is reported (never the value). `Plan:` is allowed only with the neutral value "standard" (T-PAID: promptPlan).
 * Mode from AI_PAYLOAD_GUARD: 'enforce' (default: the call fails with 'payload_rejected' and the caller uses its non-AI path), 'report' (log only), 'off'.
 */
export const PROMPT_GUARD_LABELS = [
  'age', 'gender', 'gender preference', 'gender composition', 'sex', 'birthday', 'birth date', 'birthdate', 'date of birth', 'dob', 'zodiac', 'zodiac sign', 'star sign',
  'occupation', 'job', 'job title', 'what i do', 'profession', 'employer', 'first name', 'last name', 'full name', 'display name', 'user name', 'username',
  'email', 'phone', 'phone number', 'religion', 'race', 'ethnicity', 'national origin', 'nationality', 'disability', 'marital status', 'family status',
  'sexual orientation', 'income', 'source of income', 'bio', 'about me', 'hard nos', 'hard no', 'cultural openness', 'badge', 'badges', 'boost', 'boosted',
  'sponsored', 'subscription', 'plan', 'plan tier', 'photo', 'photos', 'user id', 'user_id',
] as const;
const labelRe = (labels: readonly string[]) => labels.map((l) => l.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '[ _]')).join('|');
const LABEL_LINE_RE = new RegExp(`(?:^|[\\n|;,(])\\s*(?:[-*\u2022]\\s*)?(${labelRe(PROMPT_GUARD_LABELS)})\\s*[:=]\\s*(\\S[^\\n|;]{0,40})?`, 'gi');
/** JSON-key form: skips labels that appear as KEYS of a response-format example (e.g. "hard_nos": [...] asks the model for output; it sends nothing). */
const JSON_KEY_SKIP = new Set<string>(['hard nos', 'hard no', 'user id', 'user_id', 'photo', 'photos', 'badge', 'badges', 'subscription', 'sponsored', 'about me', 'job', 'profession', 'employer']);
const JSON_KEY_LABELS = PROMPT_GUARD_LABELS.filter((l) => !JSON_KEY_SKIP.has(l));
const JSON_KEY_RE = new RegExp(`"(${labelRe(JSON_KEY_LABELS)})"\\s*:\\s*(\\S[^,}\\n]{0,40})?`, 'gi');
export const NEUTRAL_LABEL_VALUES: Record<string, RegExp> = { plan: /^["']?standard\b/i };
/** Labels that are only a leak when the value looks like a real id: response-format examples such as {"user_id": "c1"} (a pseudonymous ref) are fine. */
export const LABEL_FLAGGED_ONLY_IF: Record<string, RegExp> = { 'user id': /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}/i };

/** First forbidden labelled field in a piece of prompt text, as { label }, or null. Never returns the value. */
export function findForbiddenPromptText(text: string): { label: string } | null {
  if (!text) return null;
  for (const re of [LABEL_LINE_RE, JSON_KEY_RE]) {
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) {
      const label = m[1].toLowerCase().replace(/_/g, ' ');
      const neutral = NEUTRAL_LABEL_VALUES[label];
      if (neutral && neutral.test((m[2] || '').trim())) continue;
      const only = LABEL_FLAGGED_ONLY_IF[label];
      if (only && !only.test(m[2] || '')) continue;
      return { label };
    }
  }
  return null;
}

/** Scans the system prompt and all messages of a request. */
export function findForbiddenPromptField(req: Pick<AiRequest, 'system' | 'messages'>): { label: string; where: string } | null {
  const sys = findForbiddenPromptText(req.system || '');
  if (sys) return { label: sys.label, where: 'system' };
  for (let i = 0; i < (req.messages?.length || 0); i++) {
    const hit = findForbiddenPromptText(req.messages[i].content || '');
    if (hit) return { label: hit.label, where: `message ${i}` };
  }
  return null;
}

export type PromptGuardMode = 'enforce' | 'report' | 'off';
export function promptGuardMode(env: Env = defaultEnv): PromptGuardMode {
  const v = (env('AI_PAYLOAD_GUARD') || '').toLowerCase();
  return v === 'report' || v === 'off' ? v : 'enforce';
}

/** True when the active provider is valid and has its key. Use it where the old code checked "is ANTHROPIC_API_KEY set". */
export function aiConfigured(env: Env = defaultEnv): boolean {
  try { return !!resolveAiConfig(env).apiKey; } catch { return false; }
}

/** Reasoning effort that is valid for the model: omitted for models without the parameter; 'none' only on grok-4.3 (others 400). */
export function xaiReasoningEffort(model: string, wanted: string): string | undefined {
  if (!/^grok-4\.(3|5|6|7)(?![0-9])/.test(model)) return undefined;
  if (wanted === 'none' && !/^grok-4\.3(?![0-9])/.test(model)) return 'low';
  return wanted;
}

const supportsBetweenTools = (model: string) => /^claude-sonnet-5-5/.test(model);

// ---------- request builders (provider specific, pure) ----------
export function buildXaiRequest(cfg: AiConfig, req: AiRequest & { _retry?: boolean }, stream: boolean): { url: string; headers: Record<string, string>; body: string } {
  const model = cfg.models[req.tier];
  const input: Array<{ role: string; content: string }> = [];
  if (req.system) input.push({ role: 'system', content: req.system });
  for (const m of req.messages) input.push({ role: m.role, content: m.content });
  const body: Record<string, unknown> = { model, input, max_output_tokens: req.maxTokens, store: false };
  if (stream) body.stream = true;
  if (req.json && cfg.jsonMode) body.text = { format: { type: 'json_object' } };
  const baseEffort = req.reasoningEffort ?? cfg.effort[req.tier];
  const wanted = req._retry && baseEffort !== 'none' ? 'low' : baseEffort; // retry after an empty/cut-off reply: less reasoning
  const effort = xaiReasoningEffort(model, wanted);
  if (effort) body.reasoning = { effort };
  return {
    url: `${cfg.baseUrl}/responses`,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.apiKey}` },
    body: JSON.stringify(body),
  };
}

export function buildAnthropicRequest(cfg: AiConfig, req: AiRequest & { _retry?: boolean }, stream: boolean): { url: string; headers: Record<string, string>; body: string } {
  const model = cfg.models[req.tier];
  // max_tokens includes thinking on Sonnet 5.5, so the smart tier keeps at least 2048 (the old 1024/1536 ended with no text).
  const maxTokens = req.tier === 'smart' ? Math.max(req.maxTokens, 2048) : req.maxTokens;
  const body: Record<string, unknown> = { model, max_tokens: maxTokens, messages: req.messages };
  if (req.system) body.system = req.system;
  if (stream) body.stream = true;
  if (supportsBetweenTools(model)) body.thinking = { type: 'between_tools' };
  return {
    url: `${cfg.baseUrl}/messages`,
    headers: { 'x-api-key': String(cfg.apiKey), 'anthropic-version': ANTHROPIC_VERSION, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  };
}

// ---------- response parsers (provider specific, pure) ----------
const emptyUsage = (): AiUsage => ({ inputTokens: 0, outputTokens: 0, reasoningTokens: 0, cachedInputTokens: 0, totalTokens: 0, costUsd: null });
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

type Parsed = { text: string; truncated: boolean; usage: AiUsage; error?: AiError };

/** xAI Responses API object -> text (output_text parts of message items only: reasoning items are skipped), usage, truncation. */
export function parseXaiResponse(data: any): Parsed {
  const usage = emptyUsage();
  const u = data?.usage;
  if (u) {
    usage.inputTokens = num(u.input_tokens);
    usage.outputTokens = num(u.output_tokens); // includes reasoning tokens
    usage.reasoningTokens = num(u.output_tokens_details?.reasoning_tokens);
    usage.cachedInputTokens = num(u.input_tokens_details?.cached_tokens);
    usage.totalTokens = num(u.total_tokens) || usage.inputTokens + usage.outputTokens;
    const ticks = u.cost_in_usd_ticks;
    usage.costUsd = typeof ticks === 'number' && Number.isFinite(ticks) ? ticks / XAI_TICKS_PER_USD : null;
  }
  if (data?.error || data?.status === 'failed') {
    return { text: '', truncated: false, usage, error: { kind: 'provider', message: sanitizeMessage(data?.error?.message ?? data?.error?.code ?? 'response failed') } };
  }
  let text = '';
  for (const item of Array.isArray(data?.output) ? data.output : []) {
    if (item?.type !== 'message' || !Array.isArray(item.content)) continue;
    for (const part of item.content) if (part?.type === 'output_text' && typeof part.text === 'string') text += part.text;
  }
  const truncated = data?.status === 'incomplete' && (data?.incomplete_details?.reason ?? 'max_output_tokens') === 'max_output_tokens';
  return { text, truncated, usage };
}

/** Anthropic Messages object -> first text block, usage, truncation (stop_reason max_tokens). */
export function parseAnthropicMessage(data: any): Parsed {
  const usage = emptyUsage();
  usage.inputTokens = num(data?.usage?.input_tokens);
  usage.outputTokens = num(data?.usage?.output_tokens);
  usage.cachedInputTokens = num(data?.usage?.cache_read_input_tokens);
  usage.totalTokens = usage.inputTokens + usage.outputTokens;
  if (data?.type === 'error' || data?.error) {
    return { text: '', truncated: false, usage, error: { kind: 'provider', message: sanitizeMessage(data?.error?.message ?? 'error') } };
  }
  let text = '';
  for (const b of Array.isArray(data?.content) ? data.content : []) {
    if (b && b.type === 'text' && typeof b.text === 'string') { text = b.text; break; } // a reply can START with an empty thinking block
  }
  return { text, truncated: data?.stop_reason === 'max_tokens', usage };
}

// ---------- helpers ----------
/** Error text that is safe to log: key-looking strings removed, capped at 300 chars. */
export function sanitizeMessage(raw: unknown, secret?: string): string {
  let s = typeof raw === 'string' ? raw : JSON.stringify(raw ?? '');
  if (secret && secret.length >= 6) s = s.split(secret).join('[key]');
  s = s.replace(/\b(xai|sk|key|Bearer)[-_ ]?[A-Za-z0-9_\-]{12,}/g, '[key]');
  return s.length > 300 ? `${s.slice(0, 300)}...` : s;
}

/** First {...} in the text (the way every JSON caller already extracted it). null when there is none or it is not valid JSON. */
export function extractJsonObject(text: string | null | undefined): any | null {
  const m = (text ?? '').match(/\{[\s\S]*\}/);
  if (!m) return null;
  try { return JSON.parse(m[0]); } catch { return null; }
}

/** Parsed JSON object from a result, or null when the call failed, was truncated, was empty/thinking-only or is not JSON. */
export function parseJsonObject(result: Pick<AiResult, 'ok' | 'text' | 'truncated'> | null | undefined): any | null {
  if (!result || !result.ok || result.truncated) return null;
  return extractJsonObject(result.text);
}

const RETRYABLE = new Set([408, 409, 425, 429, 500, 502, 503, 504]);

/** Reads SSE `data:` lines from a body and calls onData with each payload string. */
export async function readSse(body: ReadableStream<Uint8Array>, onData: (data: string) => void | Promise<void>): Promise<void> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  const flushLine = async (line: string) => {
    const l = line.endsWith('\r') ? line.slice(0, -1) : line;
    if (!l.startsWith('data:')) return;
    const data = l.slice(5).trim();
    if (data && data !== '[DONE]') await onData(data);
  };
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const line of lines) await flushLine(line);
  }
  buffer += decoder.decode();
  if (buffer) await flushLine(buffer);
}

export type AiDeps = {
  fetch?: typeof fetch;
  env?: Env;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  log?: (line: string) => void;
  /** Daily spend cap. Default: the Postgres-backed port when SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY exist (Edge runtime), else none (tests, scripts). Pass null to turn it off. */
  budget?: BudgetPort | null;
};

type SendInternal = AiRequest & { _retry?: boolean };
const SOFT: ReadonlySet<AiFailure> = new Set<AiFailure>(['empty', 'truncated', 'invalid_json']);
const STOP: ReadonlySet<AiFailure> = new Set<AiFailure>(['kill_switch', 'feature_disabled', 'vendor_gate', 'payload_rejected', 'budget_cap', 'zdr_missing']);

function failureOf(kind: AiErrorKind, status?: number): AiFailure {
  if (kind === 'http') return status === 429 ? 'rate_limited' : status && status >= 500 ? 'provider_5xx' : 'provider_4xx';
  if (kind === 'provider') return 'provider_5xx';
  return kind;
}


// ---------- one-time zero-data-retention header check ----------
export const ZDR_HEADER = 'x-zero-data-retention';
export type ZdrCheck = { header: 'present' | 'absent'; value: string | null };
let zdrChecked = false;
let zdrLast: ZdrCheck | null = null;
/** What the one-time check saw (null until the first xAI response). */
export function zdrCheckResult(): ZdrCheck | null { return zdrLast; }
/** Tests only: forget the one-time result so the next xAI response is checked again. */
export function resetZdrCheckForTests(): void { zdrChecked = false; zdrLast = null; }
/** Reads the header from a Response-like object. The value is capped and sanitized; an empty value counts as present with ''. */
export function readZdrHeader(res: { headers?: { get(name: string): string | null } } | null | undefined): ZdrCheck {
  const raw = res?.headers?.get?.(ZDR_HEADER);
  if (raw === null || raw === undefined) return { header: 'absent', value: null };
  // header values are short words (e.g. 'true' / 'false'); anything odd is reduced to safe chars
  return { header: 'present', value: String(raw).replace(/[^A-Za-z0-9_.:-]/g, '').slice(0, 40) };
}

export function createAiClient(deps: AiDeps = {}) {
  const doFetch: typeof fetch = deps.fetch ?? ((...a) => fetch(...a));
  const env = deps.env ?? defaultEnv;
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const now = deps.now ?? (() => Date.now());
  const logLine = deps.log ?? ((l: string) => console.log(l));

  function finish(cfg: AiConfig | null, req: AiRequest, t0: number, attempts: number, p: Partial<AiResult> & { ok: boolean }, status?: number): AiResult {
    const result: AiResult = {
      ok: p.ok, text: p.text ?? '', truncated: p.truncated ?? false,
      provider: cfg?.provider ?? 'xai', model: cfg?.models[req.tier] ?? '', usage: p.usage ?? emptyUsage(),
      latencyMs: Math.max(0, now() - t0), attempts, error: p.error, failure: p.failure,
    };
    if (!cfg || cfg.log) {
      // Never the prompt, the reply or any key: only counts, ids and the sanitized error.
      logLine(JSON.stringify({
        ai: true, feature: req.feature, tier: req.tier, provider: result.provider, model: result.model, ok: result.ok, status,
        latencyMs: result.latencyMs, attempts, inputTokens: result.usage.inputTokens, outputTokens: result.usage.outputTokens,
        reasoningTokens: result.usage.reasoningTokens, cachedInputTokens: result.usage.cachedInputTokens, costUsd: result.usage.costUsd,
        truncated: result.truncated, failure: result.failure, error: result.error ? { kind: result.error.kind, message: result.error.message } : undefined,
      }));
    }
    return result;
  }

  /** POST with timeout; retries 429/5xx/network once (AI_MAX_RETRIES) but never a timeout. Returns the Response or a failure. */
  async function send(cfg: AiConfig, req: SendInternal, stream: boolean, timeoutMs: number) {
    const built = cfg.provider === 'xai' ? buildXaiRequest(cfg, req, stream) : buildAnthropicRequest(cfg, req, stream);
    let attempts = 0;
    while (true) {
      attempts++;
      const controller = new AbortController();
      let timedOut = false;
      const timer = setTimeout(() => { timedOut = true; controller.abort(); }, timeoutMs);
      try {
        const res = await doFetch(built.url, { method: 'POST', headers: built.headers, body: built.body, signal: controller.signal });
        if (res.ok) {
          if (cfg.provider === 'xai' && !zdrChecked) {
            zdrChecked = true; // once per function instance, on the first successful xAI response
            zdrLast = readZdrHeader(res);
            logLine(JSON.stringify({ ai: true, zdrCheck: true, provider: 'xai', header: zdrLast.header, value: zdrLast.value }));
          }
          if (req.requireZdrHeader) {
            const zdr = readZdrHeader(res);
            const val = (zdr.value ?? '').trim().toLowerCase();
            if (cfg.provider !== 'xai' || zdr.header !== 'present' || val === 'false' || val === '0') {
              logLine(JSON.stringify({ ai: true, zdrCheck: true, enforced: true, aborted: true, provider: cfg.provider, header: zdr.header, value: zdr.value }));
              try { await res.body?.cancel?.(); } catch { /* ignore */ }
              clearTimeout(timer);
              return { fail: { kind: 'provider' as const, message: 'x-zero-data-retention response header missing' }, zdrMissing: true as const, attempts, status: res.status };
            }
          }
          return { res, timer, controller, attempts, status: res.status };
        }
        const errText = sanitizeMessage(await res.text().catch(() => ''), cfg.apiKey);
        clearTimeout(timer);
        if (RETRYABLE.has(res.status) && attempts <= cfg.maxRetries) {
          const ra = Number(res.headers.get('retry-after'));
          await sleep(Number.isFinite(ra) && ra > 0 ? Math.min(ra * 1000, 2000) : 300 * attempts);
          continue;
        }
        return { fail: { kind: 'http' as const, status: res.status, message: `HTTP ${res.status}: ${errText}` }, attempts, status: res.status };
      } catch (e: any) {
        clearTimeout(timer);
        if (timedOut || e?.name === 'AbortError') return { fail: { kind: 'timeout' as const, message: `timed out after ${timeoutMs} ms` }, attempts };
        if (attempts <= cfg.maxRetries) { await sleep(300 * attempts); continue; }
        return { fail: { kind: 'network' as const, message: sanitizeMessage(e?.message ?? 'network error', cfg.apiKey) }, attempts };
      }
    }
  }

  /** Checks that happen before any provider call. Returns a failed result, or null to go on. */
  function gate(req: AiRequest, t0: number): AiResult | null {
    let primary: AiConfig | null = null;
    try { primary = resolveAiConfig(env); } catch { /* reported by the attempt */ }
    const stop = (failure: AiFailure, message: string) => finish(primary, req, t0, 0, { ok: false, failure, error: { kind: 'config', message } });
    if (primary?.killAll || ['true', '1', 'yes', 'on'].includes((env('AI_KILL_ALL') || '').toLowerCase())) return stop('kill_switch', 'AI_KILL_ALL is on');
    if (!featureEnabled(req.feature, env)) return stop('feature_disabled', `${featureFlagName(req.feature)} is off`);
    const gate = aiVendorGateStatus(env);
    if (gate.enforced && !gate.ok) return stop('vendor_gate', `vendor gate not confirmed: ${gate.missing.join(', ')}`);
    if (req.requireZdrHeader && primary && primary.provider !== 'xai') return stop('zdr_missing', 'requireZdrHeader requires xai provider');
    const guardMode = promptGuardMode(env);
    if (req.payload !== undefined && guardMode !== 'off') {
      const bad = checkPayloadAllowlist(req.payload, 0);
      if (bad) {
        const msg = bad.why === 'never_send' ? `payload has a field that must never be sent: "${bad.key}"` : `payload has a field that is not on the allowlist: "${bad.key}"`;
        if (guardMode === 'enforce') return stop('payload_rejected', msg);
        console.warn(`[ai] payload guard (report only) ${req.feature}: ${msg}`);
      }
    }
    if (guardMode !== 'off') {
      const hit = findForbiddenPromptField(req);
      if (hit) {
        const msg = `prompt has a labelled field that must never be sent: "${hit.label}" (${hit.where})`;
        if (guardMode === 'enforce') return stop('payload_rejected', msg);
        console.warn(`[ai] prompt guard (report only) ${req.feature}: ${msg}`);
      }
    }
    return null;
  }

  /** One provider, one request body: transport + content classification. No retry for content here. */
  async function attemptOnce(cfg: AiConfig, req: SendInternal): Promise<AiResult> {
    const t0 = now();
    if (!cfg.apiKey) return finish(cfg, req, t0, 0, { ok: false, failure: 'not_configured', error: { kind: 'not_configured', message: `${cfg.keyName} not configured` } });
    const sent = await send(cfg, req, false, req.timeoutMs ?? cfg.timeoutMs);
    if ('zdrMissing' in sent && sent.zdrMissing) return finish(cfg, req, t0, sent.attempts, { ok: false, error: sent.fail, failure: 'zdr_missing' }, sent.status);
    if ('fail' in sent && sent.fail) return finish(cfg, req, t0, sent.attempts, { ok: false, error: sent.fail, failure: failureOf(sent.fail.kind, sent.fail.status) }, sent.status);
    const { res, timer, attempts, status } = sent as Extract<typeof sent, { res: Response }>;
    try {
      let data: any;
      try { data = await res.json(); } catch (e: any) {
        if (e?.name === 'AbortError') throw e;
        return finish(cfg, req, t0, attempts, { ok: false, failure: 'provider_5xx', error: { kind: 'provider', message: 'response body was not JSON' } }, status);
      }
      const parsed = cfg.provider === 'xai' ? parseXaiResponse(data) : parseAnthropicMessage(data);
      if (parsed.error) return finish(cfg, req, t0, attempts, { ok: false, usage: parsed.usage, error: parsed.error, failure: failureOf(parsed.error.kind) }, status);
      let failure: AiFailure | undefined;
      if (parsed.truncated) failure = 'truncated';
      else if (!parsed.text.trim()) failure = 'empty';
      else if (req.json && extractJsonObject(parsed.text) === null) failure = 'invalid_json';
      return finish(cfg, req, t0, attempts, { ok: !failure, text: parsed.text, truncated: parsed.truncated, usage: parsed.usage, failure, error: failure ? { kind: 'provider', message: `unusable reply: ${failure}` } : undefined }, status);
    } catch (e: any) {
      const timedOut = e?.name === 'AbortError';
      return finish(cfg, req, t0, attempts, { ok: false, failure: timedOut ? 'timeout' : 'network', error: { kind: timedOut ? 'timeout' : 'network', message: timedOut ? 'timed out reading the response' : sanitizeMessage(e?.message, cfg.apiKey) } }, status);
    } finally { clearTimeout(timer); }
  }

  /** The soft-failure retry: same provider, doubled token cap (max 4096) and low reasoning effort. */
  const retryReq = (req: AiRequest): SendInternal => ({ ...req, maxTokens: Math.min(Math.max(req.maxTokens * 2, req.maxTokens), 4096), _retry: true });

  function fallbackConfig(): AiConfig | null {
    if ((env('AI_FALLBACK_PROVIDER') || 'none').toLowerCase() === 'none') return null;
    try { const c = resolveAiConfig(env, 'fallback'); return c.apiKey ? c : null; } catch { return null; }
  }

  /**
   * One request, with the whole failure policy: primary (+1 soft retry) -> fallback provider once -> ok:false with result.failure.
   * Never throws. On ok:false the caller uses its non-AI path.
   */
  async function completeInner(req: AiRequest, t0: number): Promise<AiResult> {
    let primary: AiConfig;
    try { primary = resolveAiConfig(env); } catch (e: any) {
      const r = finish(null, req, t0, 0, { ok: false, failure: 'config', error: { kind: 'config', message: sanitizeMessage(e?.message) } });
      const fb0 = fallbackConfig();
      if (!fb0) return r;
      const rf = await attemptOnce(fb0, req);
      return { ...rf, usedFallbackProvider: true };
    }
    let r = await attemptOnce(primary, req);
    if (!r.ok && r.failure && SOFT.has(r.failure)) {
      const r2 = await attemptOnce(primary, retryReq(req));
      r = { ...r2, attempts: r.attempts + r2.attempts };
    }
    if (r.ok || (r.failure && STOP.has(r.failure)) || req.disableFallback || req.requireZdrHeader) return r;
    const fb = fallbackConfig();
    if (!fb) return r;
    let rf = await attemptOnce(fb, req);
    if (!rf.ok && rf.failure && SOFT.has(rf.failure)) rf = await attemptOnce(fb, retryReq(req));
    return { ...rf, usedFallbackProvider: true };
  }

  async function streamOnce(cfg: AiConfig, req: AiRequest, onDelta: (text: string) => void | Promise<void>): Promise<AiResult> {
    const t0 = now();
    if (!cfg.apiKey) return finish(cfg, req, t0, 0, { ok: false, failure: 'not_configured', error: { kind: 'not_configured', message: `${cfg.keyName} not configured` } });
    const sent = await send(cfg, req, true, req.timeoutMs ?? cfg.streamTimeoutMs);
    if ('fail' in sent && sent.fail) return finish(cfg, req, t0, sent.attempts, { ok: false, error: sent.fail, failure: failureOf(sent.fail.kind, sent.fail.status) }, sent.status);
    const { res, timer, attempts, status } = sent as Extract<typeof sent, { res: Response }>;
    if (!res.body) { clearTimeout(timer); return finish(cfg, req, t0, attempts, { ok: false, failure: 'provider_5xx', error: { kind: 'provider', message: 'no response body' } }, status); }
    let text = '';
    let usage = emptyUsage();
    let truncated = false;
    let completed = false;
    let error: AiError | undefined;
    try {
      await readSse(res.body, async (data) => {
        let ev: any;
        try { ev = JSON.parse(data); } catch { return; }
        if (cfg.provider === 'xai') {
          if (ev.type === 'response.output_text.delta' && typeof ev.delta === 'string') { text += ev.delta; await onDelta(ev.delta); }
          else if (ev.type === 'response.completed' || ev.type === 'response.incomplete') {
            completed = true;
            const p = parseXaiResponse(ev.response);
            usage = p.usage; truncated = p.truncated;
            if (p.error) error = p.error;
          } else if (ev.type === 'response.failed' || ev.type === 'error') {
            error = { kind: 'provider', message: sanitizeMessage(ev.response?.error?.message ?? ev.error?.message ?? ev.message ?? 'stream failed', cfg.apiKey) };
          }
        } else {
          if (ev.type === 'message_start') { usage.inputTokens = num(ev.message?.usage?.input_tokens); }
          else if (ev.type === 'content_block_delta' && ev.delta?.type === 'text_delta' && typeof ev.delta.text === 'string') { text += ev.delta.text; await onDelta(ev.delta.text); }
          else if (ev.type === 'message_delta') {
            usage.outputTokens = num(ev.usage?.output_tokens) || usage.outputTokens;
            if (ev.delta?.stop_reason === 'max_tokens') truncated = true;
          } else if (ev.type === 'message_stop') completed = true;
          else if (ev.type === 'error') error = { kind: 'provider', message: sanitizeMessage(ev.error?.message ?? 'stream failed', cfg.apiKey) };
        }
      });
    } catch (e: any) {
      const timedOut = e?.name === 'AbortError';
      error = { kind: timedOut ? 'timeout' : 'network', message: timedOut ? `stream timed out after ${req.timeoutMs ?? cfg.streamTimeoutMs} ms` : sanitizeMessage(e?.message, cfg.apiKey) };
    } finally { clearTimeout(timer); }
    if (!error && !completed) error = { kind: 'provider', message: 'stream ended before the response completed' };
    usage.totalTokens = usage.totalTokens || usage.inputTokens + usage.outputTokens;
    let failure: AiFailure | undefined = error ? failureOf(error.kind) : undefined;
    if (!error && truncated) failure = 'truncated';
    else if (!error && !text.trim()) failure = 'empty';
    return finish(cfg, req, t0, attempts, { ok: !failure, text, truncated, usage, error: error ?? (failure ? { kind: 'provider', message: `unusable reply: ${failure}` } : undefined), failure }, status);
  }

  /**
   * Streams text deltas to onDelta and resolves with the full result. Fallback / retry happen only while NOTHING has been streamed
   * yet (the client must never see two answers glued together). ok:false with text '' = send your own fallback line; ok:false
   * with text = a stream cut off mid-way (keep or drop the partial text as you did before).
   */
  async function streamInner(req: AiRequest, onDelta: (text: string) => void | Promise<void>, t0: number): Promise<AiResult> {
    let sentAny = false;
    const guarded = async (t: string) => { sentAny = true; await onDelta(t); };
    let primary: AiConfig | null = null;
    try { primary = resolveAiConfig(env); } catch (e: any) {
      const fb0 = fallbackConfig();
      if (!fb0) return finish(null, req, t0, 0, { ok: false, failure: 'config', error: { kind: 'config', message: sanitizeMessage(e?.message) } });
    }
    let r = primary ? await streamOnce(primary, req, guarded) : null;
    if (r && (r.ok || sentAny || (r.failure && STOP.has(r.failure)))) return r;
    const fb = fallbackConfig();
    if (!fb) return r as AiResult;
    const rf = await streamOnce(fb, req, guarded);
    return { ...rf, usedFallbackProvider: true };
  }

  const budgetPort: BudgetPort | null = deps.budget !== undefined ? deps.budget : supabaseBudgetPort(env, (u, i) => doFetch(u, i as RequestInit) as any);

  /** Reserve against the daily cap BEFORE the provider is called; null = go on. Fail closed on any doubt. */
  async function reserveBudget(req: AiRequest, t0: number): Promise<{ stopped?: AiResult; estMicro: number }> {
    if (!budgetPort) return { estMicro: 0 };
    let model = AI_DEFAULTS.xai[req.tier] as string;
    try { model = resolveAiConfig(env).models[req.tier]; } catch { /* the call itself will report the config error */ }
    const chars = (req.system?.length ?? 0) + req.messages.reduce((n, m) => n + (m.content?.length ?? 0), 0);
    const estMicro = estimateCallMicroUsd(priceForModel(model), chars, req.maxTokens);
    const d = await budgetPort.reserve(req.feature, estMicro);
    if (d.ok) return { estMicro };
    let primary: AiConfig | null = null;
    try { primary = resolveAiConfig(env); } catch { /* ignore */ }
    return { estMicro, stopped: finish(primary, req, t0, 0, { ok: false, failure: 'budget_cap', error: { kind: 'config', message: d.message } }) };
  }
  async function settleBudget(req: AiRequest, estMicro: number, r: AiResult): Promise<void> {
    if (!budgetPort) return;
    const u = r.usage;
    let billed = 0; // micro-USD that this call really cost
    if (u.costUsd !== null && u.costUsd !== undefined) billed = u.costUsd * 1e6;
    else if (u.totalTokens > 0) { const [pin, pout] = priceForModel(r.model); billed = u.inputTokens * pin + Math.max(u.outputTokens, u.reasoningTokens) * pout; }
    else if (r.ok) billed = estMicro; // an ok reply with no usage block: assume the worst
    // A soft retry (unusable reply, asked again) is billed twice; transport errors are not billed at all (no usage).
    const actual = billed > 0 && (r.attempts || 1) > 1 ? billed * Math.min(r.attempts, 3) : billed;
    await budgetPort.settle(req.feature, estMicro, Math.min(actual, estMicro * 3), r.ok);
  }

  async function complete(req: AiRequest): Promise<AiResult> {
    const t0 = now();
    const stopped = gate(req, t0);
    if (stopped) return stopped;
    const b = await reserveBudget(req, t0);
    if (b.stopped) return b.stopped;
    let r: AiResult;
    try { r = await completeInner(req, t0); } catch (e) { await budgetPort?.settle(req.feature, b.estMicro, b.estMicro, false); throw e; }
    await settleBudget(req, b.estMicro, r);
    return r;
  }

  async function streamText(req: AiRequest, onDelta: (text: string) => void | Promise<void>): Promise<AiResult> {
    const t0 = now();
    const stopped = gate(req, t0);
    if (stopped) return stopped;
    const b = await reserveBudget(req, t0);
    if (b.stopped) return b.stopped;
    let r: AiResult;
    try { r = await streamInner(req, onDelta, t0); } catch (e) { await budgetPort?.settle(req.feature, b.estMicro, b.estMicro, false); throw e; }
    await settleBudget(req, b.estMicro, r);
    return r;
  }

  return { complete, streamText, config: () => resolveAiConfig(env), configured: () => aiConfigured(env) };
}

// Default client used by the functions: reads the env on every call.
export const aiComplete = (req: AiRequest): Promise<AiResult> => createAiClient().complete(req);
export const aiStreamText = (req: AiRequest, onDelta: (text: string) => void | Promise<void>): Promise<AiResult> => createAiClient().streamText(req, onDelta);
