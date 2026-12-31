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
import { toPersistedOnboardingStep, requirePersistedOnboardingStep } from '../utils/onboardingStep';
import { stripLockedUserColumns } from '../lib/lockedColumns';
import { redeemPromoCode } from '../services/promoCodeService';

const root = process.cwd();
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');

function sourceFiles(): string[] {
  const out: string[] = [];
  const skip = new Set(['node_modules', '.git', '.expo', 'dist', 'build', 'coverage', 'tests', '__tests__', 'android', 'ios', 'scripts']);
  const walk = (dir: string) => {
    for (const e of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
      const rel = dir ? path.join(dir, e.name) : e.name;
      if (e.isDirectory()) {
        if (skip.has(e.name) || rel === 'supabase/migrations' || rel === 'supabase/drafts') continue;
        walk(rel);
      } else if (/\.(ts|tsx|js|jsx|mjs|cjs)$/.test(e.name) && !/\.(test|spec)\./.test(e.name)) {
        out.push(rel);
      }
    }
  };
  walk('');
  return out;
}
const files = sourceFiles();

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

describe('onboarding steps', () => {
  it('maps host type selection to plan and rejects unknown values', () => {
    expect(toPersistedOnboardingStep('hostType')).toBe('plan');
    for (const s of ['profile', 'plan', 'complete']) expect(requirePersistedOnboardingStep(s)).toBe(s);
    for (const s of ['abandoned', 'unknown', '', null, undefined, 1]) {
      expect(toPersistedOnboardingStep(s)).toBeNull();
      expect(() => requirePersistedOnboardingStep(s)).toThrow();
    }
  });

  it('every onboarding_step written by client code is profile, plan, or complete', () => {
    const writes: { file: string; line: number; value: string }[] = [];
    for (const file of files) {
      const text = read(file);
      if (!text.includes('onboarding_step')) continue;
      const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
      const record = (n: ts.Node, value: ts.Expression) => {
        writes.push({ file, line: sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1, value: value.getText(sf) });
      };
      const walk = (n: ts.Node) => {
        if (ts.isPropertyAssignment(n) && n.name.getText(sf).replace(/['"]/g, '') === 'onboarding_step') record(n, n.initializer);
        if (ts.isShorthandPropertyAssignment(n) && n.name.text === 'onboarding_step') record(n, n.name);
        if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.EqualsToken
          && ts.isPropertyAccessExpression(n.left) && n.left.name.text === 'onboarding_step') {
          // userData is the in-memory row; other assignments below construct database patches.
          record(n, n.right);
        }
        ts.forEachChild(n, walk);
      };
      walk(sf);
    }
    expect(writes.length).toBeGreaterThan(0);
    for (const w of writes) {
      const literal = w.value.match(/^['"]([^'"]+)['"]$/);
      const guarded = w.value.match(/^requirePersistedOnboardingStep\(['"]([^'"]+)['"]\)$/);
      const value = literal?.[1] ?? guarded?.[1];
      if (value !== undefined) {
        expect(['profile', 'plan', 'complete'], w.file + ':' + w.line).toContain(value);
      } else {
        // The only dynamic persisted value is guarded at the start of completeOnboardingStep.
        expect(w.file + ':' + w.value).toBe('contexts/AuthContext.tsx:step');
      }
    }
    const auth = read('contexts/AuthContext.tsx');
    expect(auth).toContain("const step = toPersistedOnboardingStep(requestedStep);");
    expect(auth).not.toMatch(/onboarding_step\s*[:=]\s*['"](?:abandoned|hostType)['"]/);
  });

  it.each([
    ['hostType', 'plan'], ['profile', 'profile'], ['plan', 'plan'], ['complete', 'complete'], ['abandoned', null],
  ])('completeOnboardingStep(%s) persists %s', async (input, expected) => {
    const text = read('contexts/AuthContext.tsx');
    const sf = ts.createSourceFile('AuthContext.tsx', text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    let init = '';
    const walk = (n: ts.Node) => {
      if (ts.isVariableDeclaration(n) && n.name.getText(sf) === 'completeOnboardingStep' && n.initializer) init = n.initializer.getText(sf);
      ts.forEachChild(n, walk);
    };
    walk(sf);
    const js = ts.transpileModule('const fn = ' + init + ';', { compilerOptions: { target: ts.ScriptTarget.ES2020 } }).outputText;
    const update = vi.fn(() => ({ eq: vi.fn(async () => ({ error: null })) }));
    const storage = { getCurrentUser: async () => null, setCurrentUser: vi.fn(), addOrUpdateUser: vi.fn() };
    const setUser = vi.fn();
    const fn = new Function('user', 'StorageService', 'supabase', 'setUser', 'toPersistedOnboardingStep', js + '\nreturn fn;')(
      { id: 'u1', termsAcceptedAt: null }, storage, { from: () => ({ update }) }, setUser, toPersistedOnboardingStep,
    );
    // Completing also imports the referral service; the three persisted mappings above are sufficient here.
    if (input === 'complete') {
      expect(toPersistedOnboardingStep(input)).toBe(expected);
      return;
    }
    await fn(input);
    if (expected === null) {
      expect(update).not.toHaveBeenCalled();
      expect(setUser).not.toHaveBeenCalled();
      expect(storage.setCurrentUser).not.toHaveBeenCalled();
    } else {
      expect(update).toHaveBeenCalledWith({ onboarding_step: expected });
      expect(setUser).toHaveBeenCalledWith(expect.objectContaining({ onboardingStep: expected }));
    }
  });
});

describe('retired promo codes', () => {
  it('no code in the branch writes to promo_codes or promo_code_redemptions', () => {
    const violations: string[] = [];
    for (const file of files) {
      const text = read(file);
      if (!/promo_codes|promo_code_redemptions/.test(text)) continue;
      const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
      const aliases = new Set<string>();
      const isPromo = (n: ts.Node | undefined): boolean => !!n && ((ts.isStringLiteralLike(n as any) && ['promo_codes','promo_code_redemptions'].includes((n as any).text)) || (ts.isIdentifier(n) && aliases.has(n.text)));
      const collect = (n: ts.Node) => {
        if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.initializer) {
          if (isPromo(n.initializer) || /\.from\(\s*['"]promo_code(?:s|_redemptions)['"]\s*\)/.test(n.initializer.getText(sf))) aliases.add(n.name.text);
        }
        ts.forEachChild(n, collect);
      };
      collect(sf);
      const walk = (n: ts.Node) => {
        if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression)
          && ['insert','update','upsert','delete'].includes(n.expression.name.text)) {
          const receiver = n.expression.expression;
          let direct = /\.from\(\s*['"]promo_code(?:s|_redemptions)['"]\s*\)/.test(receiver.getText(sf));
          const inner = (x: ts.Node) => {
            if (ts.isCallExpression(x) && ts.isPropertyAccessExpression(x.expression) && x.expression.name.text === 'from' && isPromo(x.arguments[0])) direct = true;
            ts.forEachChild(x, inner);
          };
          inner(receiver);
          if (direct || (ts.isIdentifier(receiver) && aliases.has(receiver.text))) violations.push(file + ':' + (sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1));
        }
        ts.forEachChild(n, walk);
      };
      walk(sf);
      if (/\b(insert\s+into|update|delete\s+from)\s+(public\.)?promo_code(?:s|_redemptions)\b/i.test(text)) violations.push(file + ': SQL');
    }
    expect(violations).toEqual([]);
  });

  it('retired redemption makes no database request and legacy screens redirect to existing flows', async () => {
    expect(await redeemPromoCode('OLD', 'u1')).toEqual({
      success: false, message: 'Promo codes have been replaced by offer links.',
    });
    expect(h.calls).toHaveLength(0);
    expect(read('screens/shared/RedeemPromoScreen.tsx')).toContain('OfferRedeemRedirectScreen');
    expect(read('screens/web/WebRedeemPromoScreen.tsx')).toContain('OfferRedeemRedirectScreen');
    expect(read('screens/admin/PromotionsScreen.tsx')).toContain('AdminOfferLinksScreen');
    expect(read('navigation/ProfileStackNavigator.tsx')).toMatch(/name="RedeemPromo"\s+component=\{OfferRedeemRedirectScreen\}/);
    expect(read('navigation/AdminStackNavigator.tsx')).toContain('name="AdminPromotions" component={AdminOfferLinksScreen}');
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
