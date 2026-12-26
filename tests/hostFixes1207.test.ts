import { describe, it, expect, vi } from 'vitest';

const calls: string[] = [];
vi.mock('../lib/supabase', () => {
  const make = (cols: string) => {
    const q: any = {
      eq: () => q,
      maybeSingle: async () => (cols === '*'
        ? { data: null, error: { code: '42501', message: 'permission denied for table listings' } }
        : { data: { id: 'L1', title: 'Shared listing' }, error: null }),
    };
    return q;
  };
  return {
    supabase: { auth: { getSession: async () => ({ data: { session: null } }) }, from: () => ({ select: (cols: string) => { calls.push(cols); return make(cols); } }) },
    isSupabaseConfigured: true,
  };
});

describe('CTO-44 host fixes (Dec 7 2026)', () => {
  it('signed-out shared listing link falls back to the public columns (draft 98)', async () => {
    const { getListing, LISTING_ANON_COLUMNS } = await import('../services/listingService');
    const row = await getListing('L1');
    expect(row.title).toBe('Shared listing');
    // Price picker rework: the deposit-column probe (draft 186) runs before the public-columns retry.
    // Pass 22: signed out goes straight to the public columns, so select('*') never 401s.
    expect(calls.filter((c) => c !== 'deposit_mode,security_deposit')).toEqual([LISTING_ANON_COLUMNS]);
    expect(LISTING_ANON_COLUMNS.split(',')).not.toContain('preferred_tenant_gender');
    expect(LISTING_ANON_COLUMNS.split(',')).toContain('title');
  });
});
