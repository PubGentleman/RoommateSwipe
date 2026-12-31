import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ rows: [] as any[], failUpdate: false }));
vi.mock('../lib/supabase', () => ({
  supabase: {
    from: (table: string) => {
      if (table !== 'notifications') throw new Error('Unexpected table ' + table);
      const filters: ((r: any) => boolean)[] = [];
      let update: any = null;
      let range: [number, number] | null = null;
      const q: any = {
        select: () => q,
        eq: (k: string, v: any) => { filters.push((r) => r[k] === v); return q; },
        in: (k: string, v: any[]) => { filters.push((r) => v.includes(r[k])); return q; },
        order: () => q,
        range: (a: number, b: number) => { range = [a, b]; return q; },
        update: (u: any) => { update = u; return q; },
        then: (resolve: any, reject: any) => {
          const run = () => {
            const found = db.rows.filter((r) => filters.every((f) => f(r)));
            if (update) {
              if (db.failUpdate) return { data: null, error: new Error('failed') };
              found.forEach((r) => Object.assign(r, update));
              return { data: null, error: null };
            }
            return { data: range ? found.slice(range[0], range[1] + 1) : found, error: null };
          };
          return Promise.resolve().then(run).then(resolve, reject);
        },
      };
      return q;
    },
  },
}));
vi.mock('../services/apartmentInquiryService', () => ({
  listMyApartmentInquiries: async () => ({ available: true, rows: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] }),
}));

import { clearApartmentUpdates, countApartmentUpdates, subscribeApartmentUpdates } from '../services/apartmentUpdatesService';

const note = (id: string, inquiry: string, type = 'apartment_tour_proposed', user = 'me', read = false) =>
  ({ id, user_id: user, type, read, data: { inquiry_id: inquiry } });

describe('My apartments unread status changes', () => {
  beforeEach(() => {
    db.failUpdate = false;
    db.rows = [
      note('1', 'a'),
      note('2', 'a', 'apartment_tour_scheduled'),
      note('3', 'b', 'apartment_inquiry_declined'),
      note('4', 'c', 'apartment_inquiry_closed', 'me', true),
      note('5', 'host-item', 'apartment_tour_scheduled'),
      note('6', 'c', 'message'),
      note('7', 'c', 'apartment_tour_proposed', 'other'),
    ];
  });

  it('counts distinct renter items with unread status changes', async () => {
    expect(await countApartmentUpdates('me')).toBe(2);
    expect(await countApartmentUpdates('')).toBe(0);
  });

  it('clears only those updates and notifies the sidebar', async () => {
    const listener = vi.fn();
    const off = subscribeApartmentUpdates(listener);
    await clearApartmentUpdates('me');
    off();
    expect(listener).toHaveBeenCalledTimes(1);
    expect(db.rows.filter((r) => r.read).map((r) => r.id)).toEqual(['1', '2', '3', '4']);
    expect(await countApartmentUpdates('me')).toBe(0);
  });

  it('keeps the updates unread if clearing fails', async () => {
    db.failUpdate = true;
    await expect(clearApartmentUpdates('me')).rejects.toThrow('failed');
    expect(await countApartmentUpdates('me')).toBe(2);
  });
});
