/**
 * Dec 23 2026 port-back: the live Edge Function flag rollout (Flags 1-4), the qa14 bug-fix batch, the live-in v2 flag and the
 * qa16 fixes, ported from the deployed sources into this branch. Guards against a future edit silently reverting them.
 * Pure local checks: reads the function sources and evaluates the small helper functions extracted from them (no network).
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import ts from 'typescript';

const read = (p: string) => fs.readFileSync(p, 'utf8');
const F = String.fromCharCode(96).repeat(3);

/** Extract a top-level "function name(" ... declaration by brace/line balancing after stripping types. */
function extractFn(src: string, name: string): string {
  const i = src.search(new RegExp('function ' + name + '\\s*\\('));
  if (i < 0) throw new Error('missing function ' + name);
  const lines = src.slice(i).split('\n');
  for (let n = 1; n <= lines.length; n++) {
    const chunk = lines.slice(0, n).join('\n');
    if (!chunk.trimEnd().endsWith('}')) continue;
    try {
      // transpileModule does not throw on syntax errors; check diagnostics instead
      const d = ts.transpileModule(chunk, { reportDiagnostics: true, compilerOptions: { target: ts.ScriptTarget.ES2022 } }).diagnostics ?? [];
      if (d.length === 0) return chunk;
    } catch { /* keep going */ }
  }
  throw new Error('unbalanced ' + name);
}

function load(srcFile: string, names: string[], extra = ''): Record<string, any> {
  const src = read(srcFile);
  const code = 'function __wrap(){\n' + extra + '\n' + names.map((n) => extractFn(src, n)).join('\n') + '\nreturn { ' + names.join(', ') + ' };\n}';
  const js = ts.transpileModule(code, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  return new Function(js + '\nreturn __wrap();')();
}

const PHM = 'supabase/functions/pi-host-matchmaker/index.ts';
const MGL = 'supabase/functions/match-groups-to-listings/index.ts';
const AMA = 'supabase/functions/ai-match-assistant/index.ts';
const PAA = 'supabase/functions/pi-auto-assemble/index.ts';
const CMS = 'supabase/functions/calculate-match-scores/index.ts';

describe('server flags turned on in the live Edge Functions (Dec 23 2026 rollout)', () => {
  it('Flag 1 ROOMS_FOR_RENT_ENABLED is on for match-groups-to-listings and pi-host-matchmaker only at their call sites', () => {
    expect(read(MGL)).toContain('const ROOMS_FOR_RENT = true || roomsForRentEnabledFromEnv();');
    expect(read(PHM)).toContain('if (true || roomsForRentEnabledFromEnv()) {');
    // The shared helper (re-exported to the app) keeps its default-off env check.
    expect(read('supabase/functions/_shared/roomsForRent.ts')).not.toMatch(/return true;/);
  });
  it('Flag 2 HOST_ROOMMATE_PROFILE_ENABLED is on for pi-auto-assemble and calculate-match-scores', () => {
    expect(read(PAA)).toContain('const HOST_RM_ON = true || hostRoommateServerEnabled(');
    expect(read(CMS)).toContain('const HOST_RM_ON = true || hostRoommateServerEnabled(');
  });
  it('Flag 3 MATCHING_GAPS_ENABLED is on for pi-host-matchmaker and ai-match-assistant', () => {
    expect(read(PHM)).toContain('const GAPS_ON = true || flagFromEnv(');
    expect(read(AMA)).toContain("(true || flagFromEnv(Deno.env.get('MATCHING_GAPS_ENABLED'), MATCHING_GAPS_ENABLED)) ? ' budget_no_limit, lease_flexible,' : ''");
  });
  it('Flag 4 HOST_MATCH_ALERTS_ENABLED is on for notify-host-match-alerts, still behind cron auth', () => {
    const src = read('supabase/functions/notify-host-match-alerts/index.ts');
    expect(src).toContain("if (!(true || flagFromEnv(Deno.env.get('HOST_MATCH_ALERTS_ENABLED'), HOST_MATCH_ALERTS_ENABLED)))");
    expect(src.indexOf('verifyCronAuth(req)')).toBeLessThan(src.indexOf('HOST_MATCH_ALERTS_ENABLED is off'));
  });
  it('live-in host scoring is on for livein-host-score (live v2)', () => {
    expect(read('supabase/functions/livein-host-score/index.ts')).toContain('const ENABLED = true || liveInServerEnabled(');
  });
});

describe('pi-host-matchmaker fixes (v25 cache/groups/parser, v26 empty replies)', () => {
  const src = read(PHM);
  it('7-day recommendation cache uses generated_at', () => {
    expect(src).toContain(".gte('generated_at', new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString())");
    expect(src).toContain(".order('generated_at', { ascending: false })");
    expect(src).not.toContain(".order('created_at', { ascending: false })");
  });
  it('group candidates come from live group_members, not the dropped member_count column', () => {
    expect(src).toContain('group_members(user_id, status)');
    expect(src).not.toContain(".gte('member_count', 2)");
  });
  it('uses max_tokens 4096 and reads only text blocks (qa16)', () => {
    expect(src).toContain('max_tokens: 4096,');
    expect(src).not.toContain('max_tokens: 1536');
    expect(src).toContain('const rawText = extractTextBlocks(claudeData.content);');
  });
  const J = '{"recommendations":[{"type":"renter","target_id":"c1","match_strength":"strong","reason":"r","suggested_action":"a"}],"market_insight":"m"}';
  const H = load(PHM, ['extractBalancedJson', 'parseModelJson', 'extractTextBlocks', 'safeReplyMeta']);
  it('extractTextBlocks skips thinking blocks and joins text blocks', () => {
    expect(H.extractTextBlocks([{ type: 'thinking', thinking: '', signature: 'x' }, { type: 'text', text: J }])).toBe(J);
    expect(H.extractTextBlocks([{ type: 'text', text: '{"recommendations":' }, { type: 'thinking', thinking: '' }, { type: 'text', text: '[]}' }])).toBe('{"recommendations":[]}');
    expect(H.extractTextBlocks([{ type: 'thinking', thinking: '' }])).toBe('');
    expect(H.extractTextBlocks([{ type: 'redacted_thinking', data: 'zz' }, { type: 'text', text: J }])).toBe(J);
    expect(H.extractTextBlocks(undefined)).toBe('');
  });
  it('parseModelJson tolerates fences, prose, braces in strings and trailing commas', () => {
    expect(H.parseModelJson(J)).toEqual(JSON.parse(J));
    expect(H.parseModelJson(F + 'json\n' + J + '\n' + F)).toEqual(JSON.parse(J));
    expect(H.parseModelJson('Here are my picks:\n' + J + '\nHope this helps! {note}')).toEqual(JSON.parse(J));
    expect(H.parseModelJson('x {"recommendations":[{"reason":"a } b { c"}], "market_insight":"}"} y')?.recommendations?.[0]?.reason).toBe('a } b { c');
    expect(H.parseModelJson('{"recommendations":[{"type":"renter",},],}')?.recommendations?.length).toBe(1);
    expect(Array.isArray(H.parseModelJson('[{"type":"renter"}]'))).toBe(true);
    expect(H.parseModelJson('')).toBeNull();
    expect(H.parseModelJson('not json at all')).toBeNull();
  });
  it('safeReplyMeta logs metadata only', () => {
    const meta = H.safeReplyMeta({ stop_reason: 'max_tokens', model: 'claude-sonnet-5-5', content: [{ type: 'thinking', thinking: 'SECRET THINKING' }, { type: 'text', text: 'PII TEXT' }], usage: { input_tokens: 3000, output_tokens: 1536 } });
    expect(meta).toBe('stop_reason max_tokens, block_types [thinking,text], input_tokens 3000, output_tokens 1536, model claude-sonnet-5-5');
    expect(/SECRET|PII/.test(meta)).toBe(false);
  });
});

describe('match-groups-to-listings honors budget_no_limit (v30)', () => {
  const { groupCombinedBudget } = load(MGL, ['groupCombinedBudget']);
  const m = (max: number | null, noLimit = false, complete = true) => ({ id: 'x', budgetNoLimit: noLimit, apartmentPrefs: complete ? { budgetPerPersonMax: max } : undefined });
  const decide = (members: any[], groupRent: number) => {
    const gb = groupCombinedBudget(members);
    const combined = gb.combinedBudgetMax;
    if (!gb.anyNoLimit && groupRent > combined * 1.1) return { pass: false, budgetScore: 0 };
    const capped = combined > 0 ? Math.min(100, Math.round(combined / groupRent * 80)) : 0;
    return { pass: true, budgetScore: gb.anyNoLimit ? Math.max(80, capped) : capped };
  };
  it('a no-limit member is read even with incomplete apartment prefs and keeps the group eligible', () => {
    const src = read(MGL);
    expect(src).toContain('budget_per_person_min, budget_per_person_max, budget_no_limit, preferred_trains,');
    expect(src).toContain('budgetNoLimit: prof?.budget_no_limit === true,');
    expect(src).toContain('if (!groupBudget.anyNoLimit && groupRent > combinedBudgetMax * 1.1) continue;');
    const q = decide([m(null, true, false), m(1900)], 3200);
    expect(q.pass).toBe(true);
    expect(q.budgetScore).toBeGreaterThanOrEqual(80);
  });
  it('all no-limit scores 80; capped groups are unchanged', () => {
    expect(decide([m(null, true), m(null, true)], 3200)).toEqual({ pass: true, budgetScore: 80 });
    expect(decide([m(2000), m(1900)], 3200)).toEqual({ pass: true, budgetScore: 98 });
    expect(decide([m(1000), m(900)], 3200).pass).toBe(false);
    expect(decide([m(null), m(1900)], 3200).pass).toBe(false);
  });
  it('migration private.glm_evaluate budget_no_limit is in supabase/migrations', () => {
    const sql = read('supabase/migrations/20261223224943_glm_evaluate_budget_no_limit.sql');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION private.glm_evaluate(');
    expect(sql).toContain('elsif not v_any_no_limit and l.price > v_budget * 1.1 then');
  });
});

describe('ai-match-assistant matching-gaps context and memory parser (v25)', () => {
  const mb = read('supabase/functions/_shared/matching/moveBasics.ts');
  const numStart = mb.indexOf('const num =');
  const numLine = numStart >= 0 ? mb.slice(numStart, mb.indexOf('};', numStart) + 2) : '';
  const ama = read(AMA);
  const li = ama.indexOf('const LEASE_TERM_LABELS');
  const extra = 'const MOVE_BUDGET_NO_LIMIT_VALUE = 10001;\n' + numLine + '\n' + extractFn(mb, 'budgetAnswerOf') + '\n' + ama.slice(li, ama.indexOf('};', li) + 2);
  const H = load(AMA, ['budgetTextForPrompt', 'idealRenterPrefsText', 'leaseTermsText', 'listingGapsText', 'parseModelJsonObject'], extra);
  it('budget text treats No limit as an answer', () => {
    expect(H.budgetTextForPrompt({ budget_min: null, budget_max: null, budget_no_limit: true, profile: { budget_no_limit: true } })).toBe('no budget limit');
    expect(H.budgetTextForPrompt({ budget_min: null, budget_max: 10001, profile: { budget_max: 10001 } })).toBe('no budget limit');
    expect(H.budgetTextForPrompt({ budget_min: 1300, budget_max: 1900, budget_no_limit: false, profile: { budget_min: 1300, budget_max: 1900 } })).toBe('$1300-$1900/mo');
    expect(H.budgetTextForPrompt({ budget_min: null, budget_max: null, profile: {} })).toBe('not set yet');
  });
  it('listing gaps text hides ideal-renter prefs when the host lives in and strips non-lifestyle keys', () => {
    const l = { lease_terms_offered: ['6_months', '12_months'], ideal_renter_prefs: { quiet: true, nonSmoker: true }, host_lives_in: true };
    expect(H.listingGapsText(l)).toBe(', lease terms offered: 6 months, 12 months');
    expect(H.listingGapsText({ ...l, host_lives_in: false })).toBe(", lease terms offered: 6 months, 12 months; host's ideal renter (lifestyle only): quiet home, non-smoker");
    expect(H.listingGapsText({ host_lives_in: false, ideal_renter_prefs: { quiet: true, age: '25', gender: 'female', race: 'x' } })).toBe(", host's ideal renter (lifestyle only): quiet home");
  });
  it('memory JSON parser tolerates fences and prose', () => {
    const mr = JSON.stringify({ budget_stated: 1800, new_neighborhoods: ['Bushwick'], new_memory_notes: ['likes {quiet} places'] });
    expect(JSON.stringify(H.parseModelJsonObject(mr))).toBe(mr);
    expect(JSON.stringify(H.parseModelJsonObject(F + 'json\n' + mr + '\n' + F))).toBe(mr);
    expect(JSON.stringify(H.parseModelJsonObject('Here you go: ' + mr + ' Done.'))).toBe(mr);
    expect(H.parseModelJsonObject('no json here')).toBeNull();
    expect(H.parseModelJsonObject('[1,2]')).toBeNull();
  });
  it('keeps the repo Pass 6 <profile_update> filter (repo-only improvement over the live source)', () => {
    expect(ama).toContain(".replace(/<profile_update>[\\s\\S]*?<\\/profile_update>/gi, '').replace(/<profile_update>[\\s\\S]*$/gi, '')");
  });
});

describe('pi-auto-assemble and calculate-match-scores query fixes (v25 / v22)', () => {
  it('pi-auto-assemble reads last_active_at and city from users and treats No limit as a budget answer', () => {
    const src = read(PAA);
    expect(src).toContain("auto_user:users!profiles_user_id_fkey!inner(city, last_active_at)");
    expect(src).toContain(".or('budget_max.not.is.null,budget_per_person_max.not.is.null,budget_no_limit.eq.true')");
    expect(src).toContain('budget: p.budget_no_limit === true ? 0 : (Number(p.budget_max ?? p.budget_per_person_max) || 0),');
    expect(src).not.toMatch(/\.not\('budget', 'is', null\)/);
  });
  it('calculate-match-scores no longer selects dropped profile columns', () => {
    const cols = read(CMS).match(/const PROFILE_COLUMNS = \x60([\s\S]*?)\x60;/)![1].split(',').map((s) => s.trim()).filter(Boolean);
    for (const c of ['work_schedule', 'personality_answers', 'roommate_relationship', 'shared_expenses']) expect(cols).not.toContain(c);
    expect(cols).toContain('work_hours');
  });
});
