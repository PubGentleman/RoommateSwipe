import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import React from 'react';

const h = vi.hoisted(() => ({
  cursor: 0,
  slots: [] as any[],
  reset: vi.fn(),
  navigate: vi.fn(),
}));
vi.mock('react', async (importOriginal) => {
  const actual: any = await importOriginal();
  const hooks = {
    useState: (init: any) => {
      const i = h.cursor++;
      if (!(i in h.slots)) h.slots[i] = typeof init === 'function' ? init() : init;
      return [h.slots[i], (v: any) => { h.slots[i] = typeof v === 'function' ? v(h.slots[i]) : v; }];
    },
    useCallback: (fn: any) => fn,
  };
  return { ...actual, ...hooks, default: { ...actual.default, ...hooks } };
});
vi.mock('react-native', () => ({
  Platform: { OS: 'web', select: (o: any) => o.web ?? o.default },
  View: 'View', Text: 'Text', Pressable: 'Pressable',
  StyleSheet: { create: (s: any) => s },
}));
vi.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: h.navigate }),
  useRoute: () => ({ params: {} }),
  useFocusEffect: () => {},
}));
vi.mock('../lib/supabase', () => ({ supabase: { auth: { resetPasswordForEmail: (...a: any[]) => h.reset(...a) } }, isSupabaseConfigured: true }));
vi.mock('../components/auth/AuthD3', () => ({
  WebAuthLayout: 'Layout', AuthTitle: 'Title', AuthSub: 'Sub', AuthLabel: 'Label',
  AuthInput: 'Input', AuthError: 'Error', AuthButton: 'Button', AuthLink: 'Link',
}));

import { ExistingAccountNotice } from '../components/auth/ExistingAccountNotice';
import WebForgotPasswordScreen from '../screens/web/WebForgotPasswordScreen';

function find(node: any, pred: (n: any) => boolean): any[] {
  if (Array.isArray(node)) return node.flatMap((n) => find(n, pred));
  if (!node || typeof node !== 'object') return [];
  return [...(pred(node) ? [node] : []), ...find(node.props?.children, pred)];
}
const flat = (style: any): any => {
  if (typeof style === 'function') return flat(style({ hovered: false, pressed: false }));
  if (Array.isArray(style)) return Object.assign({}, ...style.map(flat));
  return style || {};
};
function render(c: any, p: any = {}): any { h.cursor = 0; return c(p); }
const FRIENDLY = "We couldn't reach the server. Check your connection and try again.";

let win: any;
beforeEach(() => {
  h.cursor = 0; h.slots = []; h.reset.mockReset(); h.navigate.mockReset();
  win = Object.assign(new EventTarget(), { location: { origin: 'http://127.0.0.1:4878', href: 'http://127.0.0.1:4878/WebForgotPassword' } });
  vi.stubGlobal('window', win);
});
afterEach(() => vi.unstubAllGlobals());

describe('existing-account box focus ring', () => {
  for (const id of ['signup-existing-login', 'signup-existing-reset']) {
    it('draws the ring around the text of ' + id + ' and keeps a 44px tap area', () => {
      const box = ExistingAccountNotice({ onLogIn: () => {}, onResetPassword: () => {} });
      const el = find(box, (n) => n.props?.testID === id)[0];
      let link: any;
      const view = () => {
        link = render(el.type, el.props);
        const text = link.props.children({ hovered: false, pressed: false });
        return { outer: flat(link.props.style), text: flat(text.props.style) };
      };
      const initial = view();
      expect(initial.text.outlineStyle).toBeUndefined();
      link.props.onFocus();
      const focused = view();
      expect(focused.text).toMatchObject({ outlineStyle: 'solid', outlineWidth: 2, outlineColor: '#111111', outlineOffset: 4, borderRadius: 6 });
      expect(focused.outer.outlineStyle).toBe('none');
      expect(focused.outer).toMatchObject({ minHeight: 44, minWidth: 44, justifyContent: 'center', alignItems: 'flex-start' });
      expect(focused.outer.padding).toBeUndefined();
      link.props.onBlur();
      expect(view().text.outlineStyle).toBeUndefined();
    });
  }
});

describe('forgot-password network errors', () => {
  async function send() {
    let tree = render(WebForgotPasswordScreen);
    find(tree, (n) => n.type === 'Input')[0].props.onChangeText('person@rhome.test');
    tree = render(WebForgotPasswordScreen);
    await find(tree, (n) => n.type === 'Button')[0].props.onPress();
    tree = render(WebForgotPasswordScreen);
    return find(tree, (n) => n.type === 'Error')[0]?.props.children;
  }
  const cases: Array<[string, 'return' | 'throw', any]> = [
    ['Chrome returned', 'return', { name: 'AuthRetryableFetchError', status: 0, message: 'Failed to fetch' }],
    ['Safari returned', 'return', { name: 'AuthRetryableFetchError', status: 0, message: 'Load failed' }],
    ['Firefox returned', 'return', { name: 'AuthRetryableFetchError', status: 0, message: 'NetworkError when attempting to fetch resource.' }],
    ['unknown fetch failure returned', 'return', { name: 'AuthRetryableFetchError', status: 0, message: 'connection closed' }],
    ['Chrome thrown', 'throw', new TypeError('Failed to fetch')],
    ['React Native thrown', 'throw', new TypeError('Network request failed')],
  ];
  it.each(cases)('shows the existing friendly message: %s', async (_name, mode, err) => {
    if (mode === 'return') h.reset.mockResolvedValue({ error: err });
    else h.reset.mockRejectedValue(err);
    expect(await send()).toBe(FRIENDLY);
    expect(h.navigate).not.toHaveBeenCalled();
  });
  it('keeps other Supabase errors and still shows the sent screen on success', async () => {
    h.reset.mockResolvedValueOnce({ error: { name: 'AuthApiError', status: 429, message: 'For security purposes, you can only request this after 30 seconds.' } });
    expect(await send()).toBe('For security purposes, you can only request this after 30 seconds.');
    h.reset.mockResolvedValueOnce({ error: null });
    expect(await send()).toBeUndefined();
    expect(h.navigate).toHaveBeenCalledWith('WebResetEmailSent');
  });
});
