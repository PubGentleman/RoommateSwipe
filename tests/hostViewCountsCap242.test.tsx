import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { spawnSync } from 'node:child_process';

const rpc = vi.fn();
const filters: any[] = [];
vi.mock('../lib/supabase', () => ({
  supabase: {
    rpc: (...args: any[]) => rpc(...args),
    from: (table: string) => {
      const q: any = {};
      for (const op of ['select', 'eq', 'not', 'gte', 'order']) {
        q[op] = (...args: any[]) => { filters.push({ table, op, args }); return q; };
      }
      q.then = (resolve: any) => resolve({ data: [], error: null });
      return q;
    },
  },
}));

import { fetchHostListingViewCounts } from '../services/hostViewCounts';
import { getListingPerformance } from '../services/listingAnalyticsService';

const root = path.resolve(__dirname, '..');
const pg = ['/usr/lib/postgresql/17/bin', '/usr/lib/postgresql/16/bin', '/usr/lib/postgresql/15/bin']
  .find(d => ['initdb', 'pg_ctl', 'psql'].every(b => fs.existsSync(path.join(d, b))));

const daily = (n: number) => Array.from({ length: n }, (_, i) => ({
  day: new Date(Date.UTC(2026, 11, 1 + i)).toISOString().slice(0, 10),
  views: i === 0 ? 4 : 0, saves: 0, inquiries: 0,
}));
const row = (windowDays: number | null) => ({
  listing_id: 'listing-1', views: 4, unique_viewers: 2, saves: 1, inquiries: 1,
  daily: windowDays == null ? null : daily(windowDays), window_days: windowDays,
});

function screenCards(file: string, requested: number, returned: number | null) {
  const sf = ts.createSourceFile(file, fs.readFileSync(path.join(root, file), 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const declarations: string[] = [];
  const cards: string[] = [];
  const visit = (n: ts.Node) => {
    if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && ['displayedDays', 'periodCapped', 'periodLabel'].includes(n.name.text)) {
      declarations.push('const ' + n.getText(sf) + ';');
    }
    if (ts.isJsxSelfClosingElement(n) && n.tagName.getText(sf) === 'StatCard') cards.push(n.getText(sf));
    ts.forEachChild(n, visit);
  };
  visit(sf);
  const data: any = {
    windowDays: returned, totalViews: 4, uniqueViews: 2,
    totalSaves: 1, totalInquiries: 1,
  };
  const period = file.includes('/web/') ? requested + 'd' : requested;
  const code = "const ACCENT = '';\n" + declarations.join('\n') + '\nreturn [' + cards.join(',') + '];';
  const js = ts.transpileModule('return (() => {\n' + code + '\n})();', {
    compilerOptions: { jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const StatCard = () => null;
  return new Function('React', 'StatCard', 'perf', 'data', 'period', 'PERIOD_DAYS',
    'BLUE', 'PI_ACCENT', 'AMBER', 'GREEN', 'palette', 'viewTrend', 'saveTrend', 'inquiryTrend', js)(
    React, StatCard, data, data, period, { '7d': 7, '30d': 30, '90d': 90 }, '', '', '', '', {}, null, null, null,
  ) as any[];
}

describe('Performance uses the server analytics window (CTO-242)', () => {
  beforeEach(() => { rpc.mockReset(); filters.length = 0; });

  it('returns the actual window when a requested 30 days is capped to 7', async () => {
    rpc.mockResolvedValue({ data: [row(7)], error: null });
    const p = await getListingPerformance('listing-1', 30);
    expect(rpc).toHaveBeenCalledWith('get_host_listing_view_counts', { p_listing_ids: ['listing-1'], p_days: 30 });
    expect(p.windowDays).toBe(7);
    expect(p.viewsByDay).toHaveLength(7);

    const expected = new Date();
    expected.setDate(expected.getDate() - 7);
    const since = filters.find(f => f.table === 'interest_cards' && f.op === 'gte');
    expect(Math.abs(new Date(since.args[1]).getTime() - expected.getTime())).toBeLessThan(5000);
  });

  it.each([7, 30, 90])('keeps an uncapped %i-day window', async days => {
    rpc.mockResolvedValue({ data: [row(days)], error: null });
    expect((await getListingPerformance('listing-1', days)).windowDays).toBe(days);
  });

  it('keeps all-time totals without a daily array or window', async () => {
    rpc.mockResolvedValue({ data: [row(null)], error: null });
    const result = await fetchHostListingViewCounts(null, null);
    expect(result?.get('listing-1')).toMatchObject({ views: 4, daily: null, windowDays: null });
  });

  it('derives the window from daily data if only the daily array describes it', async () => {
    const r: any = row(7);
    delete r.window_days;
    rpc.mockResolvedValue({ data: [r], error: null });
    expect((await getListingPerformance('listing-1', 90)).windowDays).toBe(7);
  });

  it('leaves the window unknown when no listing row is returned', async () => {
    rpc.mockResolvedValue({ data: [], error: null });
    expect((await getListingPerformance('listing-1', 30)).windowDays).toBeNull();
  });

  const capped = [
    'Views in the last 7 days',
    'Unique viewers in the last 7 days',
    'Saves in the last 7 days',
    'Inquiries in the last 7 days',
  ];

  it.each([30, 90])('web and native Performance show the actual window for capped %i days', requested => {
    const web = screenCards('screens/web/WebListingPerformanceScreen.tsx', requested, 7);
    expect(web.map(c => c.props.label)).toEqual(capped);
    expect(web.map(c => c.props.days)).toEqual([7, 7, 7, 7]);
    const native = screenCards('screens/host/ListingPerformanceScreen.tsx', requested, 7);
    expect(native.map(c => c.props.label)).toEqual(capped);
  });

  it.each([7, 30, 90])('preserves existing labels for uncapped %i days', days => {
    const web = screenCards('screens/web/WebListingPerformanceScreen.tsx', days, days);
    expect(web.map(c => c.props.label)).toEqual(['Views in this period', 'Unique viewers in this period', 'Saves', 'Inquiries']);
    expect(web.map(c => c.props.days)).toEqual([days, days, days, days]);
    const native = screenCards('screens/host/ListingPerformanceScreen.tsx', days, days);
    expect(native.map(c => c.props.label)).toEqual(['Views', 'Unique', 'Saves', 'Inquiries']);
  });

  it.skipIf(!pg)('enforces permissions and plan limits in local PostgreSQL, and rolls back', () => {
    const result = spawnSync('bash', [path.join(root, 'scripts/test-host-view-counts242.sh')], {
      encoding: 'utf8', timeout: 60000, env: { ...process.env, PGBIN_OVERRIDE: pg },
    });
    const output = (result.stdout || '') + (result.stderr || '');
    expect(result.status, output).toBe(0);
    expect(output).toContain('PASS free host asking for 30 days gets 7 days and 7 daily rows');
    expect(output).toContain('FAIL=0');
  }, 60000);
});
