/**
 * Hard daily spend cap for every xAI call (Errol, Dec 7 2026: "hard daily cap ... about $3 a day; when reached, fall back to the non-AI ranking").
 *
 * How it works (draft 156 + 157):
 *   - before each provider call the client asks the database to RESERVE an estimated cost: public.ai_budget_reserve(feature, est_micro_usd);
 *   - the database adds it to today's counter (America/New_York day) only if the new total stays under the cap in public.ai_runtime_config
 *     (default $3.00/day) and the master switch is on; otherwise it answers { ok:false, reason } and the client returns failure 'budget_cap'
 *     WITHOUT calling the provider, so every caller drops to its non-AI path;
 *   - after the call the client SETTLES: reserve is replaced by the real cost (xAI reports cost_in_usd_ticks; otherwise the token estimate);
 *   - FAIL CLOSED: if the database cannot be reached or the RPC is missing, the call is not made.
 * The cap, the master switch and the counter live in the database, so they can be changed (or the whole thing switched off) with one SQL statement and
 * no redeploy: select public.ai_set_enabled(false);
 *
 * Only the Edge runtime has SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY. Where they are missing (unit tests, the eval script) there is no database to ask
 * and this layer is skipped (the eval script has its own spend guard).
 */
export type BudgetDecision =
  | { ok: true; reservedMicro: number }
  | { ok: false; reason: 'cap_reached' | 'disabled' | 'unavailable'; spentMicro?: number; capMicro?: number; message: string };

export interface BudgetPort {
  reserve(feature: string, estMicro: number): Promise<BudgetDecision>;
  /** Replace the reservation with the real cost. Never throws. */
  settle(feature: string, estMicro: number, actualMicro: number, ok: boolean): Promise<void>;
}

/** Output tokens that reasoning can add on top of the visible reply at 'low' effort (worst case, for the reservation only). */
export const REASONING_ALLOWANCE_TOKENS = 1500;

/**
 * Worst-case cost of one call in micro-USD (1e-6 USD) for the reservation: input at ~3.2 chars per token, output = maxTokens + reasoning allowance.
 * `price` is [USD per 1M input tokens, USD per 1M output tokens] from priceForModel in ai.ts (the only file that names models).
 */
export function estimateCallMicroUsd(price: readonly [number, number], inputChars: number, maxTokens: number): number {
  const [pin, pout] = price;
  const inTok = Math.ceil(Math.max(0, inputChars) / 3.2);
  return Math.ceil(inTok * pin + (Math.max(0, maxTokens) + REASONING_ALLOWANCE_TOKENS) * pout);
}

type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body: string; signal?: AbortSignal }) => Promise<{ ok: boolean; status: number; json(): Promise<any> }>;

/** The Postgres-backed port. Returns null where there is no Supabase service env (tests, scripts). */
export function supabaseBudgetPort(env: (k: string) => string | undefined, doFetch: FetchLike, timeoutMs = 4000): BudgetPort | null {
  const url = (env('SUPABASE_URL') || '').replace(/\/+$/, '');
  const key = env('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) return null;
  async function rpc(name: string, args: Record<string, unknown>): Promise<any> {
    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await doFetch(`${url}/rest/v1/rpc/${name}`, {
        method: 'POST',
        headers: { apikey: key!, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(args),
        signal: controller.signal,
      });
      if (!res.ok) throw new Error(`rpc ${name} http ${res.status}`);
      return await res.json();
    } finally { clearTimeout(t); }
  }
  return {
    async reserve(feature, estMicro) {
      try {
        const r = await rpc('ai_budget_reserve', { p_feature: feature, p_est_micro: Math.max(0, Math.floor(estMicro)) });
        const row = Array.isArray(r) ? r[0] : r;
        if (row && row.ok === true) return { ok: true, reservedMicro: Math.floor(estMicro) };
        const reason = row?.reason === 'disabled' ? 'disabled' : 'cap_reached';
        return { ok: false, reason, spentMicro: Number(row?.spent_micro) || undefined, capMicro: Number(row?.cap_micro) || undefined, message: reason === 'disabled' ? 'AI is switched off in ai_runtime_config' : 'daily AI spend cap reached' };
      } catch (e: any) {
        // Fail closed: no budget answer, no spend.
        return { ok: false, reason: 'unavailable', message: `budget check failed (${String(e?.message || 'error').replace(/[^A-Za-z0-9 _.:-]/g, '').slice(0, 60)})` };
      }
    },
    async settle(feature, estMicro, actualMicro, ok) {
      try { await rpc('ai_budget_settle', { p_feature: feature, p_est_micro: Math.max(0, Math.floor(estMicro)), p_actual_micro: Math.max(0, Math.floor(actualMicro)), p_ok: ok }); } catch { /* best effort: the reservation already counted */ }
    },
  };
}
