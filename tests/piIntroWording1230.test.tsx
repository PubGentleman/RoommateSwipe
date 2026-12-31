import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import * as prefill from '../utils/piPrefill';
import { PI_DRAFT_COPY } from '../constants/piDraftCopy';
import { PI_LIVE_CHIPS } from '../services/piLiveAiService';

const read = (f: string) => fs.readFileSync(path.resolve(__dirname, '..', f), 'utf8');

function evaluate(code: string, env: Record<string, any>) {
  const js = ts.transpileModule('return (() => {' + code + '})();', {
    compilerOptions: { jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS },
  }).outputText;
  const body = js.replace(/^"use strict";/, '').replace(/exports\.__esModule\s*=\s*true;?/, '');
  return new Function(...Object.keys(env), body)(...Object.values(env));
}

function shortcuts(opts: { authUser?: any; groups?: boolean; renamed?: boolean } = {}) {
  const src = read('screens/web/WebExploreScreen.tsx');
  const fnStart = src.indexOf('  const openAiWithPrompt =');
  const fnEnd = src.indexOf('  const openNotifications =', fnStart);
  const listStart = src.lastIndexOf('\n', src.indexOf('{DISCOVER_PI_SHORTCUTS.filter'));
  const endAt = src.indexOf('</Pressable>', src.indexOf('{DISCOVER_PI_SHORTCUTS.filter'));
  const listEnd = src.indexOf('\n', src.indexOf('))}', endAt));
  expect(fnStart).toBeGreaterThan(0);
  expect(listStart).toBeGreaterThan(0);
  expect(endAt).toBeGreaterThan(0);
  let expr = src.slice(listStart, listEnd).trim();
  expr = expr.slice(1, -1);
  const nav = { navigate: vi.fn() };
  const items = prefill.DISCOVER_PI_SHORTCUTS.map((s) =>
    opts.renamed ? { ...s, label: 'Renamed ' + s.id } : s);
  const nodes = evaluate(src.slice(fnStart, fnEnd) + '\nreturn (' + expr + ');', {
    React, View: 'View', Text: 'Text', Pressable: 'Pressable', s: {}, nav,
    authUser: opts.authUser ?? null, shouldShowGroupFeatures: () => !!opts.groups,
    PI_DRAFT_COPY, ...prefill, DISCOVER_PI_SHORTCUTS: items,
  });
  return { nodes: nodes as any[], nav };
}

const text = (n: any): string => {
  if (Array.isArray(n)) return n.map(text).join('');
  if (n == null || typeof n === 'boolean') return '';
  if (typeof n !== 'object') return String(n);
  return text(n.props?.children);
};

describe('Discover Pi shortcuts', () => {
  it('opens Pi with the intro prompt prefilled and reads the button as "Write an intro with Pi"', () => {
    const { nodes, nav } = shortcuts();
    expect(nodes.map(text)).toEqual(['Compare top 2', 'Estimate rent split', 'Write an intro w/ Pi']);
    const intro = nodes[2];
    expect(intro.props.accessibilityRole).toBe('button');
    expect(intro.props.accessibilityLabel).toBe('Write an intro with Pi');
    intro.props.onPress();
    expect(nav.navigate.mock.calls).toEqual([
      ['WebAIAssistant', { initialPrompt: 'Help me write a short, friendly intro message I can send.' }],
    ]);
  });

  it('keeps the other shortcuts and hides rent split for accounts without groups', () => {
    const { nodes, nav } = shortcuts({ authUser: { id: 'u1' }, groups: false });
    expect(nodes.map(text)).toEqual(['Compare top 2', 'Write an intro w/ Pi']);
    nodes[0].props.onPress();
    const all = shortcuts({ authUser: { id: 'u1' }, groups: true });
    all.nodes[1].props.onPress();
    expect(nav.navigate).toHaveBeenCalledWith('WebAIAssistant', { initialPrompt: 'Compare top 2' });
    expect(all.nav.navigate).toHaveBeenCalledWith('WebAIAssistant', { initialPrompt: 'Estimate rent split' });
    expect(nodes[0].props.accessibilityLabel).toBeUndefined();
  });

  it('chooses the intro prompt by stable id even if displayed labels change', () => {
    const { nodes, nav } = shortcuts({ renamed: true });
    nodes[2].props.onPress();
    expect(nav.navigate).toHaveBeenCalledWith('WebAIAssistant', { initialPrompt: prefill.PI_DRAFT_INTRO_PROMPT });
    expect(prefill.discoverPiShortcutPrompt('write_intro')).toBe(prefill.PI_DRAFT_INTRO_PROMPT);
  });
});

describe('intro wording', () => {
  it('uses the new listing, feed and screen-reader wording without attributing the profile-based intro to Pi', () => {
    for (const f of ['screens/web/WebListingDetailScreen.tsx', 'screens/renter/ExploreScreen.tsx', 'components/ApplicationDraftSheet.tsx']) {
      const src = read(f);
      expect(src, f).toContain('PI_DRAFT_COPY.listingIntro');
      expect(src, f).not.toContain('Draft an intro');
    }
    expect(PI_DRAFT_COPY.listingIntro).toBe('Write an intro');
    const sheet = read('components/ApplicationDraftSheet.tsx') + read('services/applicationDraftService.ts') + read('utils/applicationDraft.ts');
    expect(sheet).not.toMatch(/piDraftWithPi|piLiveAiService|functions\.invoke|DraftWithPiButton/);
    expect(read('components/pi/PiDailyFeedView.tsx')).toContain('<Text style={s.tagText}>{PI_DRAFT_COPY.feedIntroTag}</Text>');
    expect(PI_DRAFT_COPY.feedIntroTag).toBe('Suggested intro · not sent');
    expect(PI_LIVE_CHIPS.find((c) => c.id === 'write_intro')?.label).toBe('Help me write an intro');
    expect(prefill.PI_WRITE_INTRO_PROMPT).toBe('Help me write an intro');
  });

  it('uses the same shared button and line break in the chat and inquiry sheet', () => {
    for (const f of ['screens/shared/ChatScreen.tsx', 'screens/web/WebChatScreen.tsx', 'components/wholeApartment/ApartmentInquirySheet.tsx']) {
      expect(read(f), f).toContain('<DraftWithPiButton');
    }
    expect(PI_DRAFT_COPY.helper.split('\n')).toEqual(['Pi, our AI helper, writes a first draft.', 'You edit it and send it.']);
  });
});
