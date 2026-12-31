import React from 'react';
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { View, Text, Platform } from 'react-native';
import { renderToStaticMarkup } from 'react-dom/server';
import { pluralLabel } from '../utils/pluralize';

const DASH = 'components/host/HostDashboardD3.tsx';
const CARD = 'screens/web/host/_listingCard.tsx';
const NATIVE_CARD = 'screens/host/MyListingsScreen.tsx';
const PERF = 'screens/web/WebListingPerformanceScreen.tsx';
const NATIVE_PERF = 'screens/host/ListingPerformanceScreen.tsx';

const parsed = new Map<string, ts.SourceFile>();
function parse(file: string) {
  if (!parsed.has(file)) {
    parsed.set(file, ts.createSourceFile(file, fs.readFileSync(path.resolve(__dirname, '..', file), 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX));
  }
  return parsed.get(file)!;
}

function find(file: string, predicate: (n: ts.Node) => boolean): ts.Node[] {
  const out: ts.Node[] = [];
  const visit = (n: ts.Node) => {
    if (predicate(n)) out.push(n);
    ts.forEachChild(n, visit);
  };
  visit(parse(file));
  return out;
}

function fn(file: string, name: string): string {
  const nodes = find(file, n =>
    (ts.isFunctionDeclaration(n) && n.name?.text === name) ||
    (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.name.text === name));
  if (!nodes.length) return '';
  const n = nodes[0];
  if (ts.isVariableDeclaration(n)) return 'const ' + n.getText(parse(file)) + ';';
  return n.getText(parse(file));
}

function element(file: string, marker: string, levels = 0): string {
  const sf = parse(file);
  const matches: ts.JsxElement[] = find(file, n => ts.isJsxElement(n) && n.getText(sf).includes(marker)) as ts.JsxElement[];
  matches.sort((a, b) => a.getWidth(sf) - b.getWidth(sf));
  let el: ts.Node | undefined = matches[0];
  for (let i = 0; el && i < levels; i++) {
    el = el.parent;
    while (el && !ts.isJsxElement(el)) el = el.parent;
  }
  if (!el) throw new Error('Element not found: ' + marker);
  return el.getText(sf);
}

function evaluate(code: string, env: Record<string, any> = {}) {
  const js = ts.transpileModule('return (() => {\n' + code + '\n})();', {
    compilerOptions: { jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS },
  }).outputText;
  const body = js.replace(/^"use strict";/, '').replace(/exports\.__esModule\s*=\s*true;?/, '');
  const base: Record<string, any> = {
    React, View, Text, Platform, pluralLabel,
    Feather: () => null, HOST_D3: {}, st: {}, s: {}, styles: {}, COLORS: {}, GREEN: 'green', RED: 'red',
    useTheme: () => ({ theme: {} }), createStyles: () => ({}),
    ...env,
  };
  return new Function(...Object.keys(base), body)(...Object.values(base));
}

function html(node: any): string {
  return renderToStaticMarkup(React.createElement(React.Fragment, null, node));
}
function textOf(node: any): string {
  return html(node).replace(/<[^>]+>/g, '');
}

function dashboard(n: number, os = 'web') {
  const jsx = element(DASH, 'accessibilityLabel={viewsLabel(l.views)}');
  return evaluate(fn(DASH, 'viewsLabel') + '\nreturn (' + jsx + ');', { l: { views: n }, Platform: { OS: os }, b6: {}, B6: {} });
}

describe('Designer host listing labels (CTO-242)', () => {
  it.each([[0, '0 views, all time'], [1, '1 view, all time'], [5, '5 views, all time'], [1234, '1234 views, all time']])(
    'dashboard exposes %i views as visible text and an accessible label', (n, label) => {
      const node = dashboard(n as number);
      const rendered = html(node);
      expect(rendered).toContain('aria-label="' + label + '"');
      expect(node.props.accessible).toBe(true);
      expect(textOf(node)).toBe(label);
      expect(label).toBe(node.props.accessibilityLabel);
    });

  it('dashboard keeps the accessibility label on native without a web tooltip', () => {
    const node = dashboard(1, 'ios');
    expect(node.props.accessibilityLabel).toBe('1 view, all time');
    expect(node.props.accessible).toBe(true);
    expect(node.props.ref ?? node.ref).toBeFalsy();
    expect(node.props.title).toBeUndefined();
  });

  it.each([[0, '0 views, all time', '0 inquiries'], [1, '1 view, all time', '1 inquiry'], [2, '2 views, all time', '2 inquiries']])(
    'My Listings pluralizes %i', (n, viewText, inquiryText) => {
      const tokens = 'components/host/batch6Tokens.ts';
      const helpers = ['bedsLabelB6', 'bathsLabelB6', 'viewsAllTimeLabel', 'inquiriesLabel'].map(name => fn(tokens, name).replace(/^export /, '')).join('\n');
      const meta = [
        helpers,
        fn(CARD, 'beds'),
        fn(CARD, 'baths'),
        fn(CARD, 'meta'),
        'return (' + element(CARD, '<Text style={b.muted}>{meta}</Text>') + ');',
      ].join('\n');
      const rendered = textOf(evaluate(meta, { p: { bedrooms: null, bathrooms: null }, views: n, inquiries: n, b: {} }));
      expect(rendered).toBe([viewText, inquiryText].join(' · '));

      const nativeSrc = fs.readFileSync(path.resolve(__dirname, '..', NATIVE_CARD), 'utf8');
      if (nativeSrc.includes("import { ListingCard } from '../web/host/_listingCard'")) {
        expect(nativeSrc).toContain('<ListingCard');
        expect(nativeSrc).toContain('inquiries={listingInquiries.length}');
        return;
      }
      const native = element(NATIVE_CARD, '<Text style={styles.chipMutedText}>{views}', 0);
      expect(textOf(evaluate('return (' + native + ');', { views: n }))).toBe(n === 1 ? '1 view' : n + ' views');
      const nativeInq = element(NATIVE_CARD, "pluralLabel(listingInquiries.length, 'inquiry'");
      expect(textOf(evaluate('return (' + nativeInq + ');', { listingInquiries: { length: n } }))).toBe(inquiryText);
    });
});

function performance(period: '7d' | '30d' | '90d', recent: number, prior: number) {
  const code = [
    "const PERIOD_DAYS = { '7d': 7, '30d': 30, '90d': 90 };",
    fn(PERF, 'formatPctTrend'), fn(PERF, 'Trend'), fn(PERF, 'StatCard'),
    'const trend = formatPctTrend(recent, prior);',
    'return trend ? <StatCard iconColor="blue" value="1" label="Views in this period" trend={trend} days={PERIOD_DAYS[period]} /> : null;',
  ].join('\n');
  return evaluate(code, { recent, prior, period });
}

describe('Designer Performance change chips (CTO-242)', () => {
  it.each<['7d' | '30d' | '90d', number]>([['7d', 7], ['30d', 30], ['90d', 90]])('labels changes for %s', (period, days) => {
    const down = performance(period, 25, 100);
    expect(textOf(down)).toBe('1Views in this period↓ 75%');
    expect(html(down)).toContain('aria-label="Down 75% from the previous ' + days + ' days"');

    const up = performance(period, 112, 100);
    expect(textOf(up)).toBe('1Views in this period↑ 12%');
    expect(html(up)).toContain('aria-label="Up 12% from the previous ' + days + ' days"');

    const fresh = performance(period, 3, 0);
    expect(textOf(fresh)).toBe('1Views in this period↑ 100%');
    expect(html(fresh)).toContain('aria-label="Up 100% from the previous ' + days + ' days"');

    const gone = performance(period, 0, 4);
    expect(textOf(gone)).toBe('1Views in this period↓ 100%');
    expect(html(gone)).toContain('aria-label="Down 100% from the previous ' + days + ' days"');

    expect(performance(period, 10, 10)).toBeNull();
    expect(performance(period, 0, 0)).toBeNull();
    expect(performance(period, 1001, 1000)).toBeNull();
  });

  it('passes the displayed period to every Performance stat card', () => {
    const sf = parse(PERF);
    const cards = find(PERF, n => (ts.isJsxSelfClosingElement(n) || ts.isJsxOpeningElement(n)) && n.tagName.getText(sf) === 'StatCard');
    expect(cards.length).toBe(4);
    for (const c of cards) expect(c.getText(sf)).toMatch(/\bdays=\{[^}]+\}/);
  });

  it('does not repeat signs or show a direction for zero changes', () => {
    for (const [kind, text, expected] of [
      ['down', '-75%', '↓ 75%'],
      ['up', '+12%', '↑ 12%'],
      ['up', '0%', '0%'],
      ['down', '-0%', '0%'],
    ]) {
      const node = evaluate(fn(PERF, 'Trend') + '\nreturn <Trend kind={kind} text={text} days={30} />;', { kind, text });
      expect(textOf(node)).toBe(expected);
      if (expected === '0%') expect(html(node)).toContain('aria-label="No change from the previous 30 days"');
    }
  });

  it('native boost trend uses an absolute value', () => {
    const render = (value: number) => evaluate(fn(NATIVE_PERF, 'TrendBadge') + '\nreturn <Badge value={value} />;'.replace('<Badge', '<TrendBadge'), { value });
    expect(textOf(render(-20))).toBe('20%');
    expect(textOf(render(12))).toBe('12%');
    expect(textOf(render(0))).toBe('0%');
  });
});
