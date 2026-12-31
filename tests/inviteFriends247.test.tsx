import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  platform: 'web',
  width: 390,
  bottom: 0,
  user: { id: 'u1' } as any,
  rpc: null as any,
  clipboard: null as any,
  openURL: null as any,
  share: null as any,
}));

vi.mock('react', async (importOriginal) => {
  const actual: any = await importOriginal();
  const rt = (globalThis as any).__inviteTestRuntime;
  const hooks = rt.hooks;
  const patched = { ...actual, ...hooks };
  return { ...patched, default: { ...(actual.default ?? actual), ...hooks } };
});

// Vitest hoists vi.mock calls, so initialize the runtime lazily through the factory below.
vi.hoisted(() => {
  const rt: any = {
    current: null, instances: new Map(), seen: new Set(), pending: [], dirty: false,
    root: null, tree: null, contexts: new Map(),
  };
  const slot = (init: () => any) => {
    const inst = rt.current;
    const i = inst.index++;
    if (!(i in inst.hooks)) inst.hooks[i] = init();
    return inst.hooks[i];
  };
  const effect = (fn: any, deps?: any[]) => {
    const inst = rt.current;
    const i = inst.index++;
    const old = inst.hooks[i];
    if (!old || !deps || !old.deps || deps.length !== old.deps.length || deps.some((d, j) => !Object.is(d, old.deps[j]))) {
      const next: any = { effect: true, deps, cleanup: old?.cleanup };
      inst.hooks[i] = next;
      rt.pending.push(() => {
        if (typeof next.cleanup === 'function') next.cleanup();
        next.cleanup = fn();
      });
    }
  };
  rt.hooks = {
    useState: (init: any) => {
      const s = slot(() => {
        const x: any = { value: typeof init === 'function' ? init() : init };
        x.set = (v: any) => {
          const next = typeof v === 'function' ? v(x.value) : v;
          if (!Object.is(next, x.value)) { x.value = next; rt.dirty = true; }
        };
        return x;
      });
      return [s.value, s.set];
    },
    useRef: (init: any) => slot(() => ({ current: init })),
    useEffect: effect,
    useLayoutEffect: effect,
    useCallback: (fn: any, deps: any[]) => {
      const s = slot(() => ({ fn, deps }));
      if (!deps || deps.some((d, j) => !Object.is(d, s.deps[j]))) { s.fn = fn; s.deps = deps; }
      return s.fn;
    },
    useMemo: (fn: any, deps: any[]) => {
      const s = slot(() => ({ init: false, value: undefined, deps: [] }));
      if (!s.init || !deps || deps.some((d, j) => !Object.is(d, s.deps[j]))) { s.init = true; s.value = fn(); s.deps = deps; }
      return s.value;
    },
    useId: () => slot(() => 'id-' + Math.random().toString(36).slice(2)),
    useContext: (ctx: any) => rt.contextStack?.length && rt.lookup(ctx),
  };
  (globalThis as any).__inviteTestRuntime = rt;
});

vi.mock('react-native', async () => {
  const React: any = await import('react');
  class Value {
    v: number;
    constructor(v: number) { this.v = v; }
    setValue(v: number) { this.v = v; }
    stopAnimation() {}
    interpolate() { return 0; }
  }
  const RN: any = {
    Platform: { get OS() { return h.platform; }, select: (o: any) => o[h.platform] ?? o.default },
    View: 'View', Text: 'Text', Pressable: 'Pressable', Image: 'Image', ScrollView: 'ScrollView',
    TextInput: 'TextInput',
    Modal: ({ visible, children }: any) => visible ? React.createElement('Modal', null, children) : null,
    Animated: {
      Value, View: 'Animated.View', Text: 'Animated.Text',
      timing: () => ({ start: () => {} }),
    },
    Easing: { ease: (x: number) => x },
    StyleSheet: { create: (x: any) => x, flatten: (x: any) => x },
    useWindowDimensions: () => ({ width: h.width, height: 844, fontScale: 1, scale: 1 }),
    Share: {
      dismissedAction: 'dismissedAction', sharedAction: 'sharedAction',
      share: (...args: any[]) => h.share(...args),
    },
    Linking: {
      openURL: (...args: any[]) => h.openURL(...args),
      canOpenURL: () => { throw new Error('canOpenURL must not be used'); },
    },
    AccessibilityInfo: {
      announceForAccessibility: vi.fn(),
      isReduceMotionEnabled: () => Promise.resolve(false),
      addEventListener: () => ({ remove() {} }),
      sendAccessibilityEvent: vi.fn(),
    },
    AppState: { currentState: 'active', addEventListener: () => ({ remove() {} }) },
  };
  return { ...RN, default: RN };
});
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: h.bottom, left: 0, right: 0 }) }));
vi.mock('@react-navigation/native', async () => {
  const React: any = await import('react');
  return {
    useNavigation: () => ({ navigate() {}, canGoBack: () => false }),
    useFocusEffect: (cb: any) => React.useEffect(cb, [cb]),
  };
});
vi.mock('expo-clipboard', () => ({ setStringAsync: (...args: any[]) => h.clipboard(...args) }));
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ user: h.user, isLoading: false }) }));
vi.mock('../components/boost/ReferralCelebration', () => ({ ReferralCelebration: () => null }));
vi.mock('../components/boost/InviteQr', () => ({ default: () => null }));

vi.mock('../assets/images/editorial/nyc-roommates-living-room.jpg', () => ({ default: 1 }));

vi.mock('../components/NativeRenterChrome', () => ({ useNativeInviteHeader: () => {} }));
vi.mock('../screens/web/_shell', () => ({ WebPage: ({ children }: any) => children }));
vi.mock('@expo/vector-icons', () => ({ Feather: 'Feather' }));

import React from 'react';
import { InviteFriendsFrame } from '../screens/web/BoostWebFrame';
import { supabase } from '../lib/supabase';
import { getMyReferralsOverview } from '../services/profileBoostGrantsService';
import { InviteFriendsBody } from '../components/boost/InviteFriendsBody';
import { INVITE_COPY, REFERRAL_TERMS_LINE } from '../constants/boostDraftStrings';

const rt: any = (globalThis as any).__inviteTestRuntime;
const FRAGMENT = Symbol.for('react.fragment');

type Node = { type: string; props: any; children: any[]; parent?: Node };

function expand(el: any, path: string, parent?: Node): any[] {
  if (el == null || typeof el === 'boolean') return [];
  if (Array.isArray(el)) return el.flatMap((e, i) => expand(e, path + '.' + (e?.key ?? i), parent));
  if (typeof el === 'string' || typeof el === 'number') return [String(el)];
  const type = el.type;
  const key = el.key != null ? ':k' + el.key : '';
  const p = path + '/' + key;
  if (type === FRAGMENT) return expand(el.props.children, p + 'f', parent);
  if (type && typeof type === 'object' && type.Provider === type) {
    const previous = rt.contextStack;
    rt.contextStack = [...(previous ?? []), { ctx: type._context ?? type, value: el.props.value, provider: type }];
    try { return expand(el.props.children, p + 'c', parent); }
    finally { rt.contextStack = previous; }
  }
  if (type && typeof type === 'object' && type._context) {
    return expand(el.props.children, p + 'c', parent);
  }
  if (typeof type === 'function' || (type && typeof type === 'object' && type.render)) {
    const id = p + ':' + (type.name || 'component');
    let inst = rt.instances.get(id);
    if (!inst) { inst = { hooks: [], index: 0 }; rt.instances.set(id, inst); }
    rt.seen.add(id);
    const prev = rt.current;
    rt.current = inst;
    inst.index = 0;
    let out: any;
    try {
      out = typeof type === 'function' ? type(el.props) : type.render(el.props, el.props.ref ?? el.ref ?? null);
    } finally { rt.current = prev; }
    return expand(out, id, parent);
  }
  const node: Node = { type, props: el.props, children: [], parent };
  const ref = el.props.ref ?? el.ref;
  if (ref && typeof ref === 'object') {
    ref.current = node.props.__refTarget ?? { focus() {}, select() {} };
    ref.current = (node as any).__target ??= { focus() {}, select() {} };
  }
  const style = el.props.style;
  if (typeof style === 'function') node.props = { ...el.props, style: style({ pressed: false }) };
  node.children = expand(el.props.children, p + 'h', node);
  return [node];
}

function cleanupInstance(inst: any) {
  for (const s of inst.hooks) if (s?.effect && typeof s.cleanup === 'function') { try { s.cleanup(); } catch {} s.cleanup = null; }
}

function render() {
  let loops = 0;
  do {
    if (++loops > 30) throw new Error('Too many renders');
    rt.dirty = false;
    rt.seen = new Set();
    rt.tree = expand(rt.root, 'root');
    for (const [id, inst] of rt.instances) {
      if (!rt.seen.has(id)) { cleanupInstance(inst); rt.instances.delete(id); }
    }
    const pending = rt.pending.splice(0);
    pending.forEach((fn: () => void) => fn());
  } while (rt.dirty);
}

async function flush() {
  for (let i = 0; i < 8; i++) {
    render();
    await Promise.resolve();
  }
  render();
}

function all(nodes: any[] = rt.tree): Node[] {
  return nodes.flatMap((n) => typeof n === 'string' ? [] : [n, ...all(n.children)]);
}
function find(id: string): Node | undefined { return all().find((n) => n.props?.testID === id); }
function get(id: string): Node {
  const n = find(id);
  if (!n) throw new Error('Missing ' + id + '\n' + text());
  return n;
}
function text(nodes: any[] = rt.tree): string {
  return nodes.map((n) => typeof n === 'string' ? n : text(n.children)).join(' ');
}
function byLabel(label: string): Node {
  const n = all().find((x) => x.type === 'Pressable' && (x.props.accessibilityLabel === label));
  if (!n) throw new Error('Missing button ' + label + '\n' + text());
  return n;
}
async function press(target: string | Node) {
  const n = typeof target === 'string' ? (find(target) ?? byLabel(target)) : target;
  if (!n.props.disabled) n.props.onPress?.();
  await flush();
}
async function mount() {
  rt.root = React.createElement(InviteFriendsBody);
  await flush();
}

const DATA = {
  code: 'RHOME-TESTA7',
  friends: [
    { referral_id: '1', first_name: 'A', status: 'pending' },
    { referral_id: '2', first_name: 'B', status: 'joined' },
    { referral_id: '3', first_name: 'C', status: 'boost_earned' },
  ],
  can_enter_code_late: true,
};

const DESKTOP = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0 Safari/537.36';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1';
const ANDROID = 'Mozilla/5.0 (Linux; Android 15; Pixel 9) Chrome/130.0 Mobile Safari/537.36';

let nav: any;
let assign: any;

beforeEach(() => {
  vi.useFakeTimers();
  h.platform = 'web';
  h.width = 390;
  h.bottom = 0;
  h.user = { id: 'u1' };
  h.rpc = vi.fn(async () => ({ data: DATA, error: null }));
  h.clipboard = vi.fn(async () => true);
  h.openURL = vi.fn(async () => undefined);
  h.share = vi.fn(async () => ({ action: 'sharedAction' }));
  (supabase as any).rpc = (...args: any[]) => h.rpc(...args);

  assign = vi.fn();
  const win: any = new EventTarget();
  win.location = { assign };
  win.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  const doc: any = new EventTarget();
  doc.visibilityState = 'visible';
  doc.hasFocus = () => true;
  doc.activeElement = null;
  doc.body = {};
  doc.querySelector = () => null;
  let style: any = null;
  doc.getElementById = () => style;
  doc.createElement = () => ({ setAttribute() {}, getAttribute() {}, remove() {} });
  doc.head = { appendChild(el: any) { style = el; } };
  doc.bodyContains = false;
  nav = { userAgent: IPHONE, maxTouchPoints: 0 };
  vi.stubGlobal('window', win);
  vi.stubGlobal('document', doc);
  vi.stubGlobal('navigator', nav);

  rt.contextStack = [];
  rt.lookup = (ctx: any) => {
    for (let i = rt.contextStack.length - 1; i >= 0; i--) {
      const c = rt.contextStack[i];
      if (c.ctx === ctx || c.provider === ctx.Provider) return c.value;
    }
    return ctx._currentValue ?? ctx._defaultValue;
  };
});

afterEach(() => {
  for (const inst of rt.instances.values()) cleanupInstance(inst);
  rt.instances.clear();
  rt.pending = [];
  rt.root = null;
  rt.tree = [];
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('referral service separates errors from unavailable invites', () => {
  it('returns a ready invite', async () => {
    const r = await getMyReferralsOverview();
    expect(r).toMatchObject({ available: true, error: false, code: DATA.code, link: 'https://rhomeapp.io/invite/RHOME-TESTA7' });
  });
  it('marks RPC errors as errors', async () => {
    h.rpc.mockResolvedValue({ data: null, error: { message: 'failed' } });
    expect(await getMyReferralsOverview()).toMatchObject({ available: false, error: true, code: '' });
  });
  it('marks thrown network errors as errors', async () => {
    h.rpc.mockRejectedValue(new Error('network'));
    expect(await getMyReferralsOverview()).toMatchObject({ available: false, error: true, code: '' });
  });
  it.each([null, { available: false, code: '' }, { code: null }])('keeps a successful unavailable response separate: %j', async (data) => {
    h.rpc.mockResolvedValue({ data, error: null });
    const r = await getMyReferralsOverview();
    expect(r.error).toBe(false);
    expect(r.code).toBe('');
  });
});

describe('Invite friends screen', () => {
  it.each([
    ['ios', 390, 'sms:&body='],
    ['android', 390, 'sms:?body='],
    ['ios', 1280, 'sms:&body='],
    ['android', 1280, 'sms:?body='],
  ] as const)('native %s at width %i shows text and email', async (os, width, prefix) => {
    h.platform = os; h.width = width;
    await mount();
    await press('invite-text-friend');
    expect(h.openURL).toHaveBeenLastCalledWith(prefix + encodeURIComponent(INVITE_COPY.smsBody(DATA.code)));
    expect(find('invite-desktop-qr')).toBeUndefined();
    h.openURL.mockRejectedValueOnce(new Error('no mail'));
    await press('invite-email-friend');
    expect(get('invite-fallback-dialog')).toBeTruthy();
    await press(INVITE_COPY.copyEmail);
    expect(h.clipboard).toHaveBeenLastCalledWith('Subject: ' + INVITE_COPY.emailSubject + '\n\n' + INVITE_COPY.emailBody(DATA.code));
    expect(h.clipboard.mock.calls.at(-1)[0]).toContain(INVITE_COPY.emailFooter());
  });

  it.each([
    [IPHONE, 1440, 'sms:&body='],
    [ANDROID, 390, 'sms:?body='],
  ] as const)('mobile web shows text regardless of layout width', async (ua, width, prefix) => {
    nav.userAgent = ua; h.width = width;
    await mount();
    await press('invite-text-friend');
    expect(assign).toHaveBeenCalledWith(prefix + encodeURIComponent(INVITE_COPY.smsBody(DATA.code)));
    await press('invite-text-friend');
    expect(assign).toHaveBeenCalledTimes(1);
    expect(find('invite-desktop-qr')).toBeUndefined();
  });

  it.each([1440, 390])('desktop web hides Text a friend at width %i', async (width) => {
    nav.userAgent = DESKTOP; h.width = width;
    await mount();
    expect(find('invite-text-friend')).toBeUndefined();
    expect(text()).not.toContain(INVITE_COPY.textFriend);
    expect(get('invite-desktop-qr')).toBeTruthy();
    expect(text()).toContain(INVITE_COPY.qrTitle);
  });

  it('keeps the specified order and existing progress mapping', async () => {
    await mount();
    const t = text();
    const order = [
      INVITE_COPY.textFriend, INVITE_COPY.emailFriend, INVITE_COPY.moreWays,
      REFERRAL_TERMS_LINE, INVITE_COPY.backupTitle, DATA.code, INVITE_COPY.progressTitle, INVITE_COPY.howTitle,
    ].map((s) => t.indexOf(s));
    expect(order.every((n) => n >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(text()).toContain(INVITE_COPY.friendFinished);
    expect(get('invite-late-row')).toBeTruthy();
    expect(find('invite-share-link')).toBeUndefined();
  });

  it('shows loading without zero counts or partial links', async () => {
    h.rpc.mockReturnValue(new Promise(() => {}));
    await mount();
    expect(text()).toContain(INVITE_COPY.loadingLink);
    expect(text()).toContain(INVITE_COPY.loadingProgress);
    expect(text()).not.toContain('rhomeapp.io/invite/');
    for (const id of ['invite-text-friend', 'invite-email-friend', 'invite-more-ways', 'invite-copy-code', 'invite-copy-link']) {
      expect(get(id).props.disabled).toBe(true);
    }
  });

  it('shows a load error and retries', async () => {
    h.rpc.mockResolvedValueOnce({ data: null, error: { message: 'x' } });
    await mount();
    expect(text()).toContain(INVITE_COPY.errorTitle);
    expect(text()).not.toContain(INVITE_COPY.unavailableTitle);
    await press('invite-retry');
    expect(text()).not.toContain(INVITE_COPY.errorTitle);
    expect(get('invite-code').children).toContain(DATA.code);
  });

  it('times out after 10 seconds and ignores late responses', async () => {
    let resolve: any;
    h.rpc.mockReturnValueOnce(new Promise((r) => { resolve = r; }));
    await mount();
    await vi.advanceTimersByTimeAsync(10000);
    await flush();
    expect(text()).toContain(INVITE_COPY.errorTitle);
    resolve({ data: DATA, error: null });
    await flush();
    expect(text()).toContain(INVITE_COPY.errorTitle);
  });

  it('shows unavailable separately', async () => {
    h.rpc.mockResolvedValue({ data: { code: '' }, error: null });
    await mount();
    expect(text()).toContain(INVITE_COPY.unavailableTitle);
    expect(text()).not.toContain(INVITE_COPY.errorTitle);
    expect(get('invite-email-friend').props.disabled).toBe(true);
  });

  it('clears account data on sign-out', async () => {
    await mount();
    expect(text()).toContain(DATA.code);
    h.user = null;
    await flush();
    expect(text()).not.toContain(DATA.code);
  });

  it('copies code and link, with one copied state and a toast', async () => {
    await mount();
    await press('invite-copy-code');
    expect(h.clipboard).toHaveBeenLastCalledWith(DATA.code);
    expect(get('invite-copy-code').props.accessibilityLabel).toBe(INVITE_COPY.a11yCopiedCode);
    expect(text(get('boost-toast').children)).toContain(INVITE_COPY.codeCopied);
    await press('invite-copy-link');
    expect(h.clipboard).toHaveBeenLastCalledWith('https://rhomeapp.io/invite/' + DATA.code);
    expect(get('invite-copy-code').props.accessibilityLabel).toBe(INVITE_COPY.a11yCopyCode);
    expect(get('invite-copy-link').props.accessibilityLabel).toBe(INVITE_COPY.a11yCopiedLink);
    await vi.advanceTimersByTimeAsync(2000);
    await flush();
    expect(get('invite-copy-link').props.accessibilityLabel).toBe(INVITE_COPY.a11yCopyLink);
    await vi.advanceTimersByTimeAsync(1000);
    await flush();
    expect(find('boost-toast')).toBeUndefined();
  });

  it('opens manual copy when the clipboard returns false', async () => {
    h.clipboard.mockResolvedValueOnce(false);
    await mount();
    await press('invite-copy-link');
    expect(text()).toContain(INVITE_COPY.copyFailedTitle);
    const field = all().find((n) => n.type === 'TextInput')!;
    expect(field.props.value).toBe('https://rhomeapp.io/invite/' + DATA.code);
    expect(field.props.editable).toBe(false);
  });

  it('shows the web mail fallback after 1500ms', async () => {
    await mount();
    await press('invite-email-friend');
    expect(assign).toHaveBeenCalledWith(expect.stringMatching(/^mailto:\?subject=/));
    await vi.advanceTimersByTimeAsync(1499);
    await flush();
    expect(find('invite-fallback-dialog')).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    await flush();
    expect(text()).toContain(INVITE_COPY.mailFallbackTitle);
    await press(INVITE_COPY.copyEmail);
    expect(h.clipboard).toHaveBeenCalledTimes(1);
    expect(h.clipboard.mock.calls[0][0].endsWith(INVITE_COPY.emailFooter())).toBe(true);
    expect(find('invite-fallback-dialog')).toBeUndefined();
  });

  it('shows nothing when web sharing is cancelled', async () => {
    nav.share = vi.fn(async () => { const e = new Error('cancel'); e.name = 'AbortError'; throw e; });
    await mount();
    await press('invite-more-ways');
    expect(nav.share).toHaveBeenCalledWith({
      title: INVITE_COPY.emailSubject, text: INVITE_COPY.shareSheetText,
      url: 'https://rhomeapp.io/invite/' + DATA.code,
    });
    expect(h.clipboard).not.toHaveBeenCalled();
    expect(find('boost-toast')).toBeUndefined();
    expect(find('invite-fallback-dialog')).toBeUndefined();
  });

  it('shows nothing when native sharing is dismissed', async () => {
    h.platform = 'ios';
    h.share.mockResolvedValue({ action: 'dismissedAction' });
    await mount();
    await press('invite-more-ways');
    expect(h.share).toHaveBeenCalledWith({ message: INVITE_COPY.shareText(DATA.code) });
    expect(h.clipboard).not.toHaveBeenCalled();
    expect(find('boost-toast')).toBeUndefined();
    expect(find('invite-fallback-dialog')).toBeUndefined();
  });

  it('copies the link when web sharing is unavailable', async () => {
    await mount();
    await press('invite-more-ways');
    expect(h.clipboard).toHaveBeenCalledWith('https://rhomeapp.io/invite/' + DATA.code);
    expect(text()).toContain(INVITE_COPY.shareUnavailableCopied);
  });

  it('shows a dialog for other sharing errors without copying', async () => {
    nav.share = vi.fn(async () => { throw new Error('failed'); });
    await mount();
    await press('invite-more-ways');
    expect(text()).toContain(INVITE_COPY.shareFailedTitle);
    expect(h.clipboard).not.toHaveBeenCalled();
  });
});

describe('Invite friends Designer fixes', () => {
  it('desktop code card shows only the code and Copy code; the QR card copies the full link', async () => {
    nav.userAgent = DESKTOP; h.width = 1440;
    await mount();
    const card = get('invite-code').parent!.parent!.parent!;
    expect(text(card.children)).toContain(INVITE_COPY.backupTitle);
    expect(text(card.children)).toContain(DATA.code);
    expect(text(card.children)).not.toContain('rhomeapp.io/invite/');
    expect(all(card.children).filter(n => n.type === 'Pressable').map(n => n.props.testID)).toEqual(['invite-copy-code']);
    expect(find('invite-copy-link')).toBeUndefined();
    await press(byLabel(INVITE_COPY.a11yCopyLink));
    expect(h.clipboard).toHaveBeenLastCalledWith('https://rhomeapp.io/invite/' + DATA.code);
  });

  it.each([
    ['web', IPHONE, 320],
    ['web', ANDROID, 390],
    ['web', IPHONE, 1440],
    ['ios', IPHONE, 320],
    ['android', ANDROID, 320],
  ] as const)('%s mobile at %s / %i keeps both copy actions and copies the full link', async (platform, ua, width) => {
    h.platform = platform; nav.userAgent = ua; h.width = width;
    await mount();
    expect(get('invite-copy-code')).toBeTruthy();
    expect(get('invite-copy-link')).toBeTruthy();
    const full = 'https://rhomeapp.io/invite/' + DATA.code;
    if (width < 1024) {
      const shown = get('invite-mobile-link');
      expect((shown.props['aria-label'] ?? shown.props.accessibilityLabel)).toContain('rhomeapp.io/invite/' + DATA.code);
      const parts = platform === 'web' ? all(shown.children).filter(n => n.type === 'Text') : [shown];
      expect(parts.length).toBeGreaterThan(0);
      for (const part of parts) expect(part.props.numberOfLines).toBe(1);
      if (platform !== 'web') expect(shown.props.ellipsizeMode).toBe('middle');
      else {
        expect(Object.assign({}, ...parts[0].props.style)).toMatchObject({ whiteSpace: 'nowrap', textOverflow: 'ellipsis' });
        expect(parts.map(part => part.children.join('')).join('')).toBe(full.replace('https://', ''));
      }
    }
    await press('invite-copy-link');
    expect(h.clipboard).toHaveBeenLastCalledWith(full);
  });

  it.each([
    ['ios', 0, 98],
    ['ios', 34, 120],
    ['android', 0, 98],
    ['android', 34, 120],
    ['web', 0, 98],
    ['web', 34, 120],
  ] as const)('%s frame with bottom inset %i has %i bottom padding', async (platform, bottom, expected) => {
    h.platform = platform; h.width = 390; h.bottom = bottom;
    rt.root = React.createElement(InviteFriendsFrame, { title: 'Invite friends', testID: 'invite-friends-screen',
      children: React.createElement(InviteFriendsBody) });
    await flush();
    const padding = get('invite-friends-screen').props.contentContainerStyle.paddingBottom;
    if (platform === 'web') {
      expect(padding).toBe('calc(86px + max(12px, ' + bottom + 'px, env(safe-area-inset-bottom, 0px)))');
      const m = /calc\(([\d.]+)px \+ max\(([\d.]+)px, ([\d.]+)px/.exec(padding)!;
      expect(Number(m[1]) + Math.max(Number(m[2]), Number(m[3]), bottom)).toBe(expected);
    } else {
      expect(padding).toBe(expected);
    }
  });

  it('desktop frame keeps its original bottom padding', async () => {
    nav.userAgent = DESKTOP; h.width = 1440;
    rt.root = React.createElement(InviteFriendsFrame, { title: 'Invite friends', testID: 'invite-friends-screen', children: null });
    await flush();
    expect(get('invite-friends-screen').props.contentContainerStyle.paddingBottom).toBe(32);
  });
});
