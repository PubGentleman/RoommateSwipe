/** Follow-up (Dec 7 2026, 11 PM): (a) Super Interest stores the shown score (draft 136); (b) web apartment suggestions show the v23 commute score. */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'fs';

const rpcCalls: Array<{ fn: string; args: any }> = [];
let rpcImpl: (fn: string, args: any) => any = () => ({ data: null, error: null });
const tableData: Record<string, any[]> = {};
vi.mock('../lib/supabase', () => {
  const builder = (table: string) => {
    const q: any = {};
    for (const m of ['select', 'eq', 'neq', 'in', 'or', 'order', 'limit', 'gte', 'single', 'maybeSingle', 'insert', 'update', 'upsert', 'is', 'not']) q[m] = () => q;
    q.then = (res: any) => Promise.resolve({ data: tableData[table] ?? [], error: null }).then(res);
    return q;
  };
  return {
    supabase: {
      from: builder,
      rpc: (fn: string, args: any) => { rpcCalls.push({ fn, args }); return Promise.resolve(rpcImpl(fn, args)); },
      functions: { invoke: () => Promise.resolve({ data: null, error: null }) },
      auth: { getUser: async () => ({ data: { user: null } }) },
    },
  };
});
vi.mock('../utils/errorLogger', () => ({ createErrorHandler: () => () => {}, logError: () => {} }));
vi.mock('../supabase/functions/_shared/renterMonetization.ts', () => ({ SUPER_INTEREST_PACKS: {}, superInterestEnabled: () => true }));

import { sendSuperInterestServer } from '../services/superInterestCreditsService';

beforeEach(() => { rpcCalls.length = 0; rpcImpl = () => ({ data: [{ interest_card_id: 'c1', spent_from: 'free_weekly' }], error: null }); });

describe('(a) Super Interest passes the shown score', () => {
  it('sends p_score rounded 0-100 when known', async () => {
    await sendSuperInterestServer('r', 82.6);
    expect(rpcCalls[0]).toEqual({ fn: 'send_super_interest', args: { p_recipient_id: 'r', p_score: 83 } });
  });
  it('omits p_score when unknown / New / out of range', async () => {
    await sendSuperInterestServer('r', null);
    await sendSuperInterestServer('r2', 140);
    await sendSuperInterestServer('r3');
    for (const c of rpcCalls) expect(c.args.p_score).toBeUndefined();
  });
  it('falls back to the 1-arg call on a server without draft 136', async () => {
    rpcImpl = (_f, a) => (a.p_score !== undefined ? { data: null, error: { code: 'PGRST202' } } : { data: [{ interest_card_id: 'c2', spent_from: 'paid' }], error: null });
    const r = await sendSuperInterestServer('r', 70);
    expect(r.ok).toBe(true);
    expect(rpcCalls.map((c) => Object.keys(c.args).length)).toEqual([2, 1]);
  });
  it('phone deck passes the shown %', () => {
    expect(fs.readFileSync('screens/renter/RoommatesScreen.tsx', 'utf8')).toContain('sendSuperInterestServer(currentProfile.id, typeof shownSuperScore === \'number\' ? shownSuperScore : null)');
  });
});

