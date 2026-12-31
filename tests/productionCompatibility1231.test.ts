import { beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

const h = vi.hoisted(() => ({
  rows: {} as Record<string, any[]>,
  calls: [] as any[],
  failTable: '',
}));

vi.mock('../lib/supabase', () => ({
  supabase: {
    from: (table: string) => {
      const call: any = { table, filters: [] as Array<(r: any) => boolean>, ops: [] as any[] };
      h.calls.push(call);
      const q: any = {};
      for (const op of ['select','order','limit','gt','gte','lte','is','in','contains','insert','update','upsert','delete']) {
        q[op] = (...args: any[]) => {
          call.ops.push([op, ...args]);
          if (op === 'insert' || op === 'update' || op === 'upsert' || op === 'delete') call.write = op;
          if (op === 'in') call.filters.push((r: any) => args[1].includes(r[args[0]]));
          if (op === 'is') call.filters.push((r: any) => (r[args[0]] ?? null) === args[1]);
          return q;
        };
      }
      q.eq = (col: string, value: any) => {
        call.ops.push(['eq', col, value]);
        call.filters.push((r: any) => r[col] === value);
        return q;
      };
      q.or = (expr: string) => {
        call.ops.push(['or', expr]);
        call.filters.push((r: any) => expr.split(',').some((part: string) => {
          const [col, op, val] = part.split('.');
          if (op === 'is' && val === 'null') return r[col] == null;
          if (op === 'eq') return String(r[col]) === val;
          throw new Error('Unsupported filter ' + part);
        }));
        return q;
      };
      q.then = (resolve: any, reject: any) => {
        if (h.failTable === table) return Promise.resolve({ data: null, error: { message: 'unavailable' } }).then(resolve, reject);
        const data = call.write ? null : (h.rows[table] || []).filter((r: any) => call.filters.every((f: any) => f(r)));
        return Promise.resolve({ data, error: null }).then(resolve, reject);
      };
      return q;
    },
  },
}));
vi.mock('../utils/errorLogger', () => ({ createErrorHandler: () => () => {} }));
vi.mock('../utils/listingMatchScore', () => ({
  calculateListingMatchScore: () => 50,
  listingPetBlockedForUser: () => false,
}));

import { getForYouListings } from '../services/recommendationService';
import { checkForNewMatches } from '../services/savedSearchService';
import { addReaction, removeReaction } from '../services/messageService';
import { attachListingReviewCounts } from '../lib/listingVisibility';
import { stripLockedUserColumns } from '../lib/lockedColumns';

const root = process.cwd();
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');

const listing = (id: string, extra: Record<string, any> = {}) => ({
  id, host_id: 'host-' + id, title: id, rent: 1500, amenities: [],
  created_at: new Date().toISOString(), is_active: true,
  is_rented: false, is_paused: false, auto_hidden: false, is_archived: false,
  hidden_by_account_deletion: null, ...extra,
});

beforeEach(() => {
  h.calls.length = 0;
  h.failTable = '';
  h.rows = {
    listings: [
      listing('active'),
      listing('legacy-null', { is_rented: null, is_paused: null, auto_hidden: null, is_archived: null }),
      listing('inactive', { is_active: false }),
      listing('active-null', { is_active: null }),
      listing('rented', { is_rented: true }),
      listing('paused', { is_paused: true }),
      listing('hidden', { auto_hidden: true }),
      listing('archived', { is_archived: true }),
      listing('deleted-account', { hidden_by_account_deletion: 'live' }),
    ],
  };
});

const ids = (xs: string[]) => [...xs].sort();

describe('listing visibility using production columns', () => {
  it('For You and saved searches show active listings and hide unavailable ones', async () => {
    const recs = await getForYouListings('viewer', {}, 50);
    expect(ids(recs.map((r: any) => r.listing.id))).toEqual(['active', 'legacy-null']);
    const saved = await checkForNewMatches('search', {});
    expect(ids(saved.newListingIds)).toEqual(['active', 'legacy-null']);
    expect(saved.newCount).toBe(2);

    const listingOps = JSON.stringify(h.calls.filter(c => c.table === 'listings').map(c => c.ops));
    expect(listingOps).not.toContain('review_count');
    expect(h.calls.filter(c => c.table === 'listings').some(c => c.ops.some((o: any[]) => o[1] === 'status'))).toBe(false);
  });

  it('applies the same visibility rules to cached recommendations', async () => {
    h.rows.user_recommendations = h.rows.listings.map(l => ({ listing_id: l.id, score: 50, reasons: [], source: 'content' }));
    const recs = await getForYouListings('viewer', {}, 1);
    expect(ids(recs.map((r: any) => r.listing.id))).toEqual(['active', 'legacy-null']);
  });

  it.each([
    { verifiedOnly: true, noFee: true },
    { verifiedOnly: true },
    { noFee: true },
  ])('ignores retired saved-search filters %j without reading hosts', async (filters) => {
    h.rows.listings.push(listing('fee-unknown', { amenities: ['Parking'] }));
    h.rows.users = [{ id: 'host-active', identity_verified: true }];
    for (const fail of ['', 'users']) {
      h.failTable = fail;
      const saved = await checkForNewMatches('search', filters);
      expect(ids(saved.newListingIds)).toEqual(['active', 'fee-unknown', 'legacy-null']);
    }
    await checkForNewMatches('search', { ...filters, amenities: ['Parking'] });
    expect(h.calls.filter(c => c.table === 'listings').at(-1).ops).toContainEqual(['contains', 'amenities', ['Parking']]);
    expect(h.calls.some(c => c.table === 'users')).toBe(false);
  });

  it('derives review counts and keeps listings if reviews cannot be loaded', async () => {
    h.rows.property_reviews = [
      { listing_id: 'active', status: 'published' },
      { listing_id: 'active', status: 'pending' },
    ];
    expect((await attachListingReviewCounts(h.rows.listings.slice(0, 2))).map(l => l.review_count)).toEqual([1, 0]);
    h.failTable = 'property_reviews';
    const result = await attachListingReviewCounts(h.rows.listings.slice(0, 2));
    expect(result.map(l => l.id)).toEqual(['active', 'legacy-null']);
  });

  it('drops professional user fields that do not exist while keeping other profile changes', () => {
    expect(stripLockedUserColumns({
      full_name: 'Name', license_number: 'L1',
      brokerage_license: 'B1', licensing_state: 'NY', units_managed: 4,
    })).toEqual({ full_name: 'Name', license_number: 'L1' });
  });
});

describe('toggle writes', () => {
  it('adds and removes reactions without requiring update permission', async () => {
    await addReaction('m1', 'u1', '👍');
    await removeReaction('m1', 'u1', '👍');
    expect(h.calls[0].ops).toContainEqual(['upsert', { message_id: 'm1', user_id: 'u1', emoji: '👍' }, { onConflict: 'message_id,user_id,emoji', ignoreDuplicates: true }]);
    expect(h.calls[1].write).toBe('delete');
  });

  it('uses ignoreDuplicates for group likes and shortlist additions', () => {
    expect(read('services/groupService.ts')).toContain("{ onConflict: 'group_id,listing_id,user_id', ignoreDuplicates: true }");
    expect(read('services/preformedGroupService.ts')).toContain("{ onConflict: 'preformed_group_id,listing_id', ignoreDuplicates: true }");
  });
});
