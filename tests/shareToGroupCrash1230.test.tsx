import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

// A small renderer: keeps React's real contexts and uses React Navigation's real useNavigation hook.
const h = vi.hoisted(() => ({
  os: 'web',
  store: new Map<string, any[]>(),
  current: '' as string,
  cursor: 0,
  effects: [] as Array<() => void>,
  contexts: new Map<any, any[]>(),
  rootNav: { navigate: vi.fn() },
  screenNav: { navigate: vi.fn() },
  groups: [] as any[],
  copy: vi.fn(async () => true),
  send: vi.fn(async () => {}),
}));

import * as realReact from 'react';
const hooks = (() => {
  const slot = (init: () => any) => {
    if (!h.store.has(h.current)) h.store.set(h.current, []);
    const slots = h.store.get(h.current)!;
    const i = h.cursor++;
    if (!(i in slots)) slots[i] = { value: init() };
    return slots[i];
  };
  const hooks = {
    useState: (init: any) => {
      const s = slot(() => typeof init === 'function' ? init() : init);
      if (!s.set) s.set = (v: any) => { s.value = typeof v === 'function' ? v(s.value) : v; };
      return [s.value, s.set];
    },
    useEffect: (fn: any, deps?: any[]) => {
      const s = slot(() => null);
      const prev = s.value;
      if (!prev || !deps || deps.some((d, i) => !Object.is(d, prev.deps?.[i]))) {
        h.effects.push(() => {
          prev?.cleanup?.();
          const cleanup = fn();
          s.value = { deps, cleanup: typeof cleanup === 'function' ? cleanup : undefined };
        });
      }
    },
    useContext: (ctx: any) => {
      const stack = h.contexts.get(ctx);
      return stack?.length ? stack[stack.length - 1] : ctx._currentValue;
    },
  };
  return hooks;
})();
const reactInternals = (realReact as any).__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;

vi.mock('@react-navigation/native', async () => {
  const nav: any = await vi.importActual('../node_modules/@react-navigation/core/lib/module/useNavigation.js');
  return { useNavigation: nav.useNavigation };
});
vi.mock('react-native', () => ({
  Platform: { get OS() { return h.os; }, select: (o: any) => o[h.os] ?? o.default },
  View: 'View', Text: 'Text', Pressable: 'Pressable', Modal: 'Modal', ScrollView: 'ScrollView', ActivityIndicator: 'ActivityIndicator',
  useWindowDimensions: () => ({ width: 390, height: 844 }),
  StyleSheet: { create: (s: any) => s },
  BackHandler: {},
}));
vi.mock('@expo/vector-icons', () => ({ Feather: 'Feather' }));
vi.mock('../components/PrivateImage', () => ({ PrivateImage: 'PrivateImage' }));
vi.mock('../components/listingDetail/A1ApartmentCard', () => ({ copyListingLink: (...a: any[]) => (h.copy as any)(...a) }));
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('../services/groupListingShareService', () => ({
  getMyShareGroups: async () => h.groups,
  fetchSharedListings: async () => ({}),
  sendListingToGroup: (...a: any[]) => (h.send as any)(...a),
}));
vi.mock('../utils/groupListingShare', () => ({ bedsLabel: () => '', placeLabel: () => '', priceLabel: () => '' }));

import React from 'react';
// @ts-ignore React Navigation restricts package exports; this is its real context implementation.
import { NavigationContext } from '../node_modules/@react-navigation/core/lib/module/NavigationContext.js';
// @ts-ignore React Navigation restricts package exports; this is its real context implementation.
import { NavigationContainerRefContext } from '../node_modules/@react-navigation/core/lib/module/NavigationContainerRefContext.js';
import { CardShareMenuHost, useCardCopyLinkMenu } from '../components/groupShare/CardShareMenu';
import { ShareToGroupSheet } from '../components/groupShare/ShareToGroupSheet';

const app = fs.readFileSync(path.resolve(__dirname, '../App.tsx'), 'utf8');

function mountLocations() {
  const sf = ts.createSourceFile('App.tsx', app, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const hosts: boolean[] = [];
  let containers = 0;
  const visit = (n: ts.Node) => {
    if (ts.isJsxElement(n) && n.openingElement.tagName.getText(sf) === 'NavigationContainer') containers++;
    if (ts.isJsxSelfClosingElement(n) && n.tagName.getText(sf) === 'CardShareMenuHost') {
      let inside = false;
      for (let p: ts.Node | undefined = n.parent; p; p = p.parent) {
        if (ts.isJsxElement(p) && p.openingElement.tagName.getText(sf) === 'NavigationContainer') inside = true;
      }
      hosts.push(inside);
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return { hosts, containers };
}

let live = new Set<string>();
function unmount(key: string) {
  const slots = h.store.get(key);
  if (!slots) return;
  slots.forEach((s) => s.value?.cleanup?.());
  h.store.delete(key);
}
function expand(node: any, key: string): any {
  if (Array.isArray(node)) return node.map((n, i) => expand(n, key + '.' + i));
  if (!node || typeof node !== 'object' || !node.props) return node;
  const t = node.type;
  for (const ctx of [NavigationContext, NavigationContainerRefContext]) {
    if (t === ctx.Provider) {
      const stack = h.contexts.get(ctx) ?? [];
      stack.push(node.props.value);
      h.contexts.set(ctx, stack);
      try { return expand(node.props.children, key + '.p'); }
      finally { stack.pop(); }
    }
  }
  if (typeof t === 'function') {
    live.add(key);
    h.current = key;
    h.cursor = 0;
    const previous = reactInternals.H;
    reactInternals.H = hooks;
    let rendered: any;
    try { rendered = t(node.props); }
    finally { reactInternals.H = previous; }
    return expand(rendered, key + '.r');
  }
  return { ...node, props: { ...node.props, children: expand(node.props.children, key + '.c') } };
}

let tree: any;
let rootElement: () => React.ReactNode;
const flush = async () => {
  for (let i = 0; i < 4; i++) {
    live = new Set();
    tree = expand(rootElement(), 'root');
    for (const k of [...h.store.keys()]) if (!live.has(k)) unmount(k);
    h.effects.splice(0).forEach((e) => e());
    await Promise.resolve();
    await Promise.resolve();
  }
};
const all = (n: any): any[] => Array.isArray(n) ? n.flatMap(all) : !n || typeof n !== 'object' || !n.props ? [] : [n, ...all(n.props.children)];
const find = (fn: (p: any) => boolean) => all(tree).find((n) => fn(n.props));
const byTest = (id: string) => find((p) => p.testID === id);
const byText = (text: string) => all(tree).filter((n) => typeof n.props.onPress === 'function' && all(n.props.children).some((c) => c.type === 'Text' && c.props.children === text)).pop();
const press = async (n: any) => { expect(n).toBeTruthy(); await n.props.onPress({ stopPropagation() {} }); await flush(); };
const listing = { id: 'listing-1', title: 'Sunny apartment' };
const group = { id: 'g1', name: 'Group One', memberCount: 2 };

function Screen() {
  const open = useCardCopyLinkMenu();
  return React.createElement('Pressable' as any, { testID: 'card-copy-link', onPress: () => open?.(listing) });
}

async function mountApp() {
  const { hosts } = mountLocations();
  rootElement = () => {
    const inside = hosts.filter(Boolean).map(() => React.createElement(CardShareMenuHost));
    const outside = hosts.filter((x) => !x).map(() => React.createElement(CardShareMenuHost));
    return React.createElement(React.Fragment, null,
      React.createElement(NavigationContainerRefContext.Provider, { value: h.rootNav },
        ...inside,
        React.createElement(NavigationContext.Provider, { value: h.screenNav }, React.createElement(Screen))),
      ...outside);
  };
  await flush();
}
async function openGroupSheet() {
  await press(byTest('card-copy-link'));
  expect(byTest('card-share-menu')).toBeTruthy();
  await press(byTest('card-share-menu-group'));
  expect(byTest('share-to-group-sheet')?.props).toBeTruthy();
}

beforeEach(() => {
  h.os = 'web';
  h.groups = [group];
  vi.clearAllMocks();
});
afterEach(() => {
  for (const k of [...h.store.keys()]) unmount(k);
  h.effects = [];
  h.contexts.clear();
  tree = null;
  vi.useRealTimers();
});

describe('card Copy link menu -> Share to group', () => {
  it('mounts one shared host, in a single location, for every screen and platform', () => {
    const { hosts, containers } = mountLocations();
    expect(containers).toBe(1);
    expect(hosts).toHaveLength(1);
  });

  it.each(['web', 'ios', 'android'])('%s: opens the sheet and navigates to the group chat', async (os) => {
    h.os = os;
    await mountApp();
    await openGroupSheet();
    await press(byTest('share-to-group-option-g1'));
    await press(byTest('share-to-group-confirm'));
    expect(h.send).toHaveBeenCalledTimes(1);
    await press(byTest('share-to-group-open-chat'));
    expect(h.rootNav.navigate).toHaveBeenCalledTimes(1);
    if (os === 'web') expect(h.rootNav.navigate).toHaveBeenCalledWith('WebMessages', { groupId: 'g1' });
    else expect(h.rootNav.navigate).toHaveBeenCalledWith('Chat', { conversationId: 'group-g1' });
    expect(byTest('share-to-group-sheet')).toBeFalsy();
  });

  it.each(['web', 'ios', 'android'])('%s: with no groups, navigates to group creation', async (os) => {
    h.os = os;
    h.groups = [];
    await mountApp();
    await openGroupSheet();
    await press(byTest('share-to-group-create'));
    expect(h.rootNav.navigate).toHaveBeenCalledWith(os === 'web' ? 'WebNewGroup' : 'CreateGroup');
    expect(h.send).not.toHaveBeenCalled();
  });

  it('copies the link and cancels without sending', async () => {
    await mountApp();
    await press(byTest('card-copy-link'));
    await press(byText('Cancel'));
    expect(byTest('card-share-menu')).toBeFalsy();

    await press(byTest('card-copy-link'));
    vi.useFakeTimers();
    await press(byText('Copy link'));
    expect(h.copy).toHaveBeenCalledWith('listing-1');
    vi.clearAllTimers();
    vi.useRealTimers();

    await openGroupSheet();
    await press(find((p) => p.accessibilityLabel === 'Close'));
    expect(byTest('share-to-group-sheet')).toBeFalsy();
    expect(h.send).not.toHaveBeenCalled();
  });

  it('keeps screen-level callers on their own screen navigation', async () => {
    h.groups = [];
    const close = vi.fn();
    rootElement = () => React.createElement(NavigationContainerRefContext.Provider, { value: h.rootNav },
      React.createElement(NavigationContext.Provider, { value: h.screenNav },
        React.createElement(ShareToGroupSheet, { visible: true, listingId: 'listing-1', onClose: close })));
    await flush();
    await press(byTest('share-to-group-create'));
    expect(h.screenNav.navigate).toHaveBeenCalledWith('WebNewGroup');
    expect(h.rootNav.navigate).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalled();
  });
});
