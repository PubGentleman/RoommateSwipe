import { describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { filterVisibleListings } from '../lib/listingVisibility';

vi.mock('../lib/supabase', () => ({ supabase: {} }));

describe('Pi refinement storage pause', () => {
  it.each([
    ['user-1', 'commuteTime', '30'],
    ['user-1', 'culturalOpenness', 'yes'],
    ['', 'priorityFactor', 'cost'],
  ])('returns success without database access for %s / %s', async (userId, questionId, value) => {
    const src = fs.readFileSync(path.join(process.cwd(), 'services/discoverService.ts'), 'utf8');
    const sf = ts.createSourceFile('discoverService.ts', src, ts.ScriptTarget.Latest, true);
    const fn = sf.statements.find(s => ts.isFunctionDeclaration(s) && s.name?.text === 'saveRefinementAnswer');
    expect(fn).toBeDefined();
    const code = ts.transpileModule(fn!.getText(sf), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
    const access = vi.fn(() => { throw new Error('Unexpected database access'); });
    const exports: any = {};
    new Function('exports', 'supabase', code)(exports, new Proxy({}, { get: access }));
    await expect(exports.saveRefinementAnswer(userId, questionId, value)).resolves.toEqual({ success: true });
    expect(access).not.toHaveBeenCalled();
  });
});

describe('visibility query contract', () => {
  it('keeps the production visibility filters without reading retired listing status', () => {
    const ops: any[] = [];
    const q: any = {};
    for (const op of ['eq', 'or', 'is']) q[op] = (...args: any[]) => { ops.push([op, ...args]); return q; };
    expect(filterVisibleListings(q)).toBe(q);
    expect(ops).toEqual([
      ['eq', 'is_active', true],
      ['or', 'is_rented.is.null,is_rented.eq.false'],
      ['or', 'is_paused.is.null,is_paused.eq.false'],
      ['or', 'auto_hidden.is.null,auto_hidden.eq.false'],
      ['or', 'is_archived.is.null,is_archived.eq.false'],
      ['is', 'hidden_by_account_deletion', null],
    ]);
  });
});
