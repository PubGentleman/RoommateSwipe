
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

type Row = Record<string, any>;
const db: { users: Row[]; blocked: Row[]; reports: Row[] } = { users: [], blocked: [], reports: [] };

function builder(table: string) {
  const filters: ((r: Row) => boolean)[] = [];
  const rows = () => (table === 'users' ? db.users : table === 'blocked_users' ? db.blocked : table === 'reports' ? db.reports : []);
  const b: any = {
    select: () => b,
    eq: (c: string, v: any) => { filters.push((r) => r[c] === v); return b; },
    not: (c: string, op: string, v: string) => {
      if (op === 'in') { const ids = v.replace(/^\(|\)$/g, '').split(','); filters.push((r) => !ids.includes(r[c])); }
      return b;
    },
    order: () => b,
    limit: () => b,
    then: (resolve: any) => resolve({ data: rows().filter((r) => filters.every((f) => f(r))), error: null }),
  };
  return b;
}
vi.mock('../lib/supabase', () => ({ supabase: { from: (t: string) => builder(t) } }));

import { getDiscoverableGroupRenters } from '../services/groupRenterCandidatesService';

const ME = '00000000-0000-4000-8000-000000000001';
const id = (n: number) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const recent = new Date().toISOString();
const old = new Date(Date.now() - 90 * 86400000).toISOString();
const user = (n: number, over: Row = {}, profile: Row = {}): Row => ({
  id: id(n), display_name: 'Renter ' + n, avatar_url: null, role: 'renter', onboarding_step: 'complete',
  occupation: null, neighborhood: 'Bushwick', preferred_neighborhoods: null, city: 'Brooklyn', last_active_at: recent,
  account_restricted: false,
  profile: { budget_min: 1000, budget_max: 2000, preferred_neighborhoods: ['Bushwick'], photos: ['p.jpg'], search_paused: false, apartment_search_type: 'with_roommates', ...profile },
  ...over,
});

describe('Create Group picker: Other Rhome renters match the /Roommates deck (Elon guard, Dec 28 2026)', () => {
  beforeEach(() => {
    db.users = [
      user(1), // the creator
      user(2), // visible
      user(3), // blocked by me
      user(4), // blocked me
      user(5), // reported by me
      user(6, {}, { search_paused: true }),
      user(7, {}, { photos: [] }),
      user(8, {}, { apartment_search_type: 'solo' }),
      user(9, { last_active_at: old }),
      user(10, { account_restricted: true }),
      user(11),
      user(12, { role: 'host' }),
      user(13, { onboarding_step: 'profile' }),
      user(14), // visible
    ];
    db.blocked = [{ blocker_id: ME, blocked_id: id(3) }, { blocker_id: id(4), blocked_id: ME }];
    db.reports = [{ reporter_id: ME, reported_id: id(5), reported_type: 'user' }];
  });

  it('shows only deck-discoverable renters and excludes the creator, blocks both ways, reports, paused, hidden, restricted and inactive', async () => {
    const list = await getDiscoverableGroupRenters(ME);
    expect(list.map((r) => r.id).sort()).toEqual([id(2), id(11), id(14)]);
    expect(list.every((r) => r.source === 'discover')).toBe(true);
  });

  it('does not show occupation in the picker rows (Fair Housing)', () => {
    const src = readFileSync(resolve(__dirname, '../components/GroupRenterPickerModal.tsx'), 'utf8');
    const meta = src.split('\n').find((l) => l.includes('const meta =')) || '';
    expect(meta).not.toContain('occupation');
  });
});
