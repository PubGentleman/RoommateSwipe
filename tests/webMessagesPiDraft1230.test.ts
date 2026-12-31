import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

const root = path.resolve(__dirname, '..');
const compiled = new Map<string, string>();
const FRAGMENT = Symbol('fragment');

function deferred<T = any>() {
  let resolve!: (v: T) => void;
  let reject!: (e: any) => void;
  const promise = new Promise<T>((a, b) => { resolve = a; reject = b; });
  return { promise, resolve, reject };
}
const tick = () => new Promise((r) => setTimeout(r, 0));

let env: any;
let app: any;

const profile = { move_in_date: '2027-01-01', preferred_neighborhoods: ['Astoria'] };
const conv = (id: string, extra: any = {}) => ({
  matchId: id,
  matchType: 'mutual',
  participant: { id: 'other-' + id, display_name: 'Person ' + id, role: 'renter' },
  lastMessageAt: id === 'a' ? '2026-12-30T10:00:00Z' : '2026-12-29T10:00:00Z',
  unreadCount: 0,
  ...extra,
});

function createApp(screen: 'messages' | 'chat' = 'messages') {
  const instances = new Map<string, any>();
  let current: any = null;
  let dirty = true;
  let nodes: any[] = [];
  let rootComponent: any;
  const expandable = new Set(['SharedThread', 'SharedThreadKeyboard', 'SharedThreadHeader', 'SharedThreadBubble', 'SharedThreadComposer', 'SharedThreadSendButton', 'SharedThreadInput', 'SharedThreadAttachButton', 'SharedThreadSendIcon', 'SharedThreadTyping', 'SharedThreadReceiptText', 'SharedPiPill', 'SharedPiContent', 'SharedPiMark', 'IconButton', 'WebMessagesScreen', 'MessagesShell', 'InboxPiDraft', 'DraftWithPiButton', 'Bubble']);

  const slot = (init: () => any) => {
    const i = current.cursor++;
    if (!(i in current.hooks)) current.hooks[i] = init();
    return i;
  };
  const same = (a?: any[], b?: any[]) => !!a && !!b && a.length === b.length && a.every((v, i) => Object.is(v, b[i]));
  const effect = (fn: any, deps?: any[]) => {
    const ins = current;
    const i = ins.cursor++;
    const old = ins.effects[i];
    if (!old || !same(old.deps, deps)) {
      ins.pending.push(() => {
        if (ins.effects[i]?.cleanup) ins.effects[i].cleanup();
        const cleanup = fn();
        ins.effects[i] = { deps, cleanup: typeof cleanup === 'function' ? cleanup : undefined };
      });
      // Record dependencies now so a render before effects doesn't schedule duplicates.
      ins.effects[i] = { deps, cleanup: old?.cleanup };
    }
  };
  const R: any = {
    Fragment: FRAGMENT,
    createElement: (type: any, props: any, ...children: any[]) => ({
      type,
      key: props?.key ?? null,
      props: { ...(props || {}), children: children.length === 0 ? props?.children : children.length === 1 ? children[0] : children },
    }),
    useState: (init: any) => {
      const ins = current;
      const i = ins.cursor++;
      if (!(i in ins.hooks)) {
        const s: any = { value: typeof init === 'function' ? init() : init };
        s.set = (v: any) => {
          const next = typeof v === 'function' ? v(s.value) : v;
          if (!Object.is(next, s.value)) { s.value = next; dirty = true; }
        };
        ins.hooks[i] = s;
      }
      return [ins.hooks[i].value, ins.hooks[i].set];
    },
    useRef: (init: any) => current.hooks[slot(() => ({ current: init }))],
    useMemo: (fn: any, deps: any[]) => {
      const ins = current;
      const i = ins.cursor++;
      if (!ins.hooks[i] || !same(ins.hooks[i].deps, deps)) ins.hooks[i] = { deps, value: fn() };
      return ins.hooks[i].value;
    },
    useEffect: effect,
    useLayoutEffect: effect,
    useId: () => ':id:',
  };
  R.forwardRef = (fn: any) => { function SharedForward(props: any) { return fn(props, null); } Object.defineProperty(SharedForward, 'name', { value: fn.name }); return SharedForward; };
  R.memo = (x: any) => x;
  R.useCallback = (fn: any, deps: any[]) => R.useMemo(() => fn, deps);
  R.default = R;

  const cache = new Map<string, any>();
  const navigation = { navigate: vi.fn(), canGoBack: () => true, goBack: vi.fn() };

  const query = (table: string) => {
    const filters: Record<string, any> = {};
    const result = async () => {
      if (env.dbFail[table]) return { data: null, error: { message: 'failed' } };
      if (table === 'matches') {
        const id = filters.id;
        const c = env.conversations.find((x: any) => x.matchId === id);
        const override = env.matchOverrides[id] || {};
        if (env.eligibilityWait) await env.eligibilityWait.promise;
        return {
          data: {
            id, user_id_1: env.user.id, user_id_2: c?.participant?.id, match_type: c?.matchType || 'mutual',
            status: 'matched', is_support_thread: false, support_status: null, closed_at: null, ...override,
          },
          error: null,
        };
      }
      if (table === 'blocked_users') return { data: env.bidirectionalBlock ? [{ id: 'b1' }] : [], error: null };
      if (table === 'listings') {
        if (env.hostListingsWait) return env.hostListingsWait.promise;
        return { data: env.hostListings, error: null };
      }
      return { data: [], error: null };
    };
    const q: any = {
      select: () => q,
      eq: (k: string, v: any) => { filters[k] = v; return q; },
      or: () => q,
      in: () => q,
      limit: () => q,
      maybeSingle: () => result(),
      then: (a: any, b: any) => result().then(a, b),
    };
    return q;
  };

  const rn: any = {
    Platform: { OS: 'web', select: (o: any) => o.web ?? o.default },
    View: 'View', Text: 'Text', Pressable: 'Pressable', ScrollView: 'ScrollView', TextInput: 'TextInput',
    Image: 'Image', ActivityIndicator: 'ActivityIndicator',
    StyleSheet: { create: (s: any) => s },
    AccessibilityInfo: { announceForAccessibility: vi.fn() },
    useWindowDimensions: () => ({ width: env.width, height: 900 }),
  };
  const shell = (props: any) => R.createElement('Shell', props, props.children);
  const unsub = () => ({ unsubscribe() {} });

  const mocks: Record<string, any> = {
    react: R,
    'react-native': rn,
    '@react-native-async-storage/async-storage': { default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} } },
    '@react-navigation/native': {
      useNavigation: () => navigation,
      useRoute: () => ({ params: env.route }),
      useFocusEffect: (fn: any) => R.useEffect(fn, [fn]),
    },
    'contexts/AuthContext': { useAuth: () => ({ user: env.user }) },
    'contexts/ThemeContext': { useThemeContext: () => ({ theme: { textMuted: '#666' }, isDark: false }) },
    'lib/supabase': { supabase: { from: query } },
    'lib/publicColumns': { fetchMyProfileRow: async () => ({ data: profile }) },
    'services/piDraftWithPi': { draftWithPi: (...a: any[]) => env.draft(...a) },
    'services/renterPaywallService': {
      assertRoommateChatAllowed: async () => { if (env.locked) throw new Error('locked'); },
    },
    'constants/renterPaywall': { RENTER_PAYWALL_ENABLED: true },
    'services/messageService': {
      getConversations: async () => env.conversations,
      getHostConversations: async () => env.hostGroups,
      getGroupConversations: async () => env.groups,
      getMessages: (id: string) => env.getMessages(id),
      sendMessage: (...a: any[]) => env.send(...a),
      subscribeToMessages: (id: string, cb: any) => { env.subscribers[id] = cb; return () => {}; },
      subscribeToMessageReads: () => () => {},
      markMessagesAsRead: async () => {},
    },
    'services/groupService': {
      getGroupMessages: async () => [],
      sendGroupMessage: (...a: any[]) => env.send(...a),
      subscribeToGroupMessages: unsub,
      markGroupMessagesAsRead: async () => {},
    },
    'services/moderationService': {
      getBlockedUserIds: async () => env.blocked,
      blockUser: async () => {},
      reportUser: async () => {},
      isUserBlocked: async () => false,
    },
    'services/chatLeaveService': {
      getLeaveCapabilities: async () => ({ leaveInquiry: true, leaveConversation: true }),
      leaveConversation: async () => {},
      myHiddenConversationIds: async () => new Set(),
    },
    'services/superMessageService': {
      listMySuperMessageRequests: async () => env.superRequests,
      listMySentSuperMessages: async () => [],
    },
    'services/listingRoomsService': { fetchRoomLabelForListingUsers: async () => null },
    'screens/web/_shell': { C: {}, R: {}, WebPage: shell, Avatar: 'Avatar', Badge: 'Badge' },
    'screens/web/host/_shell': { HostShell: shell },
    'screens/web/_actions': { notify: vi.fn() },
    'hooks/useConversationTyping': { useConversationTyping: () => ({ notifyTyping: vi.fn(), otherTyping: false }) },
    'components/verification/VerificationStatusBadges': { useVerificationStatuses: () => ({}), isVerifiedStatus: () => false },
    'utils/displayName': {
      displayNameOf: (p: any, fallback?: string) => p?.display_name || fallback || '',
      safeInitials: () => 'P',
    },
    'utils/roleAccess': {
      resolveAppRole: (u: any) => u?.role || 'renter',
      isHostSide: (r: string) => r !== 'renter',
    },
    'components/messages/ChatPhoto': { ChatPhoto: 'ChatPhoto', imagesOfMessage: () => [] },
    'utils/asyncHelpers': { withTimeout: (p: any) => p },
    'utils/groupInvite': {
      hasUnresolvedPendingInvite: () => false,
      supersededInviteCardIds: () => new Set(),
      formatGroupInvitePreview: (x: any) => x,
    },
    'utils/hostTabsD3': { HOST_D3: {}, filterHostMessages: (x: any) => x },
    'utils/chatRowTag': { chatRowTag: () => 'Roommate' },
    'services/sidebarService': { applyUnreadToSidebarCache: () => {} },
    'utils/sidebarStats': { sumUnread: () => 0 },
    'utils/sidebarRefresh': { notifySidebarRefresh: () => {}, notifySidebarUnread: () => {} },
  };

  const real = new Set(['components/ui/SharedPiPill', 'components/messages/SharedThread', 'components/messages/MessagesD3',
    'screens/web/WebMessagesScreen', 'components/pi/WebChatPiDraft', 'components/pi/DraftWithPiButton',
    'constants/piDraftCopy', 'utils/hostInbox', 'utils/messagingAccess',
  ]);
  const generic = new Map<string, any>();

  function genericModule(name: string) {
    if (generic.has(name)) return generic.get(name);
    const props = new Map<string, any>();
    const mod = new Proxy({ __esModule: true }, {
      get(t: any, key: string) {
        if (key === 'then') return undefined;
        if (key === '__esModule') return true;
        if (key in t) return t[key];
        if (typeof key !== 'string') return undefined;
        if (!props.has(key)) {
          if (/^[A-Z][A-Z_0-9]+$/.test(key) || key === 'C' || key === 'R' || key === 'palette' || key === 'M3') {
            props.set(key, {});
          } else if (/^[A-Z]/.test(key) || key === 'default') {
            props.set(key, key);
          } else {
            props.set(key, (..._args: any[]) => undefined);
          }
        }
        return props.get(key);
      },
    });
    generic.set(name, mod);
    return mod;
  }

  function load(name: string): any {
    if (mocks[name]) {
      const m = mocks[name];
      return m.__esModule ? m : { __esModule: true, ...m };
    }
    if (!real.has(name)) return genericModule(name);
    if (cache.has(name)) return cache.get(name);
    let file = path.join(root, name + '.tsx');
    if (!fs.existsSync(file)) file = path.join(root, name + '.ts');
    if (!compiled.has(file)) {
      const source = fs.readFileSync(file, 'utf8').replace(/import\((['"][^'"]+['"])\)/g, 'Promise.resolve(require($1))');
      compiled.set(file, ts.transpileModule(source, {
        fileName: file,
        compilerOptions: {
          jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS, esModuleInterop: true,
        },
      }).outputText);
    }
    const mod: any = { exports: {} };
    cache.set(name, mod.exports);
    const req = (spec: string) => {
      if (!spec.startsWith('.')) return load(spec);
      const resolved = path.relative(root, path.resolve(path.dirname(file), spec)).split(path.sep).join('/');
      return load(resolved);
    };
    new Function('require', 'module', 'exports', 'React', 'window', 'document', compiled.get(file)!)(
      req, mod, mod.exports, R, undefined, undefined,
    );
    cache.set(name, mod.exports);
    return mod.exports;
  }

  function unmount(pathKey: string) {
    const ins = instances.get(pathKey);
    if (!ins) return;
    instances.delete(pathKey);
    for (const e of ins.effects) if (e?.cleanup) e.cleanup();
  }

  function render() {
    let visited: Set<string>;
    let loops = 0;
    do {
      if (++loops > 50) throw new Error('Render loop');
      dirty = false;
      visited = new Set();
      nodes = [];
      const walk = (n: any, p: string) => {
        if (Array.isArray(n)) { n.forEach((x, i) => walk(x, p + '/' + i)); return; }
        if (!n || typeof n !== 'object') {
          if (typeof n === 'string') nodes.push({ type: '#text', text: n, props: {} });
          return;
        }
        const childPath = p + '/' + (n.key != null ? 'key:' + n.key : '');
        if (n.type === FRAGMENT) { walk(n.props.children, childPath + '/fragment'); return; }
        if (typeof n.type === 'function' && expandable.has(n.type.name)) {
          const ip = childPath + '/' + n.type.name;
          let ins = instances.get(ip);
          if (!ins || ins.type !== n.type) {
            if (ins) unmount(ip);
            ins = { type: n.type, hooks: [], effects: [], pending: [], cursor: 0 };
            instances.set(ip, ins);
          }
          visited.add(ip);
          const prev = current;
          current = ins;
          ins.cursor = 0;
          let out: any;
          try { out = n.type(n.props); } finally { current = prev; }
          walk(out, ip);
          return;
        }
        const label = typeof n.type === 'function' ? n.type.name : n.type;
        nodes.push({ type: label, key: n.key, props: n.props });
        walk(n.props?.children, childPath + '/' + String(label));
        if (n.type === 'View' && n.props?.testID === 'chat-header') walk(n.props?.below, childPath + '/below');
      };
      walk(R.createElement(rootComponent, null), 'root');
      for (const key of [...instances.keys()]) if (!visited.has(key)) unmount(key);
      for (const ins of [...instances.values()]) {
        const pending = ins.pending.splice(0);
        pending.forEach((fn: any) => fn());
      }
    } while (dirty);
  }

  const api = {
    async flush() {
      for (let i = 0; i < 8; i++) {
        if (dirty) render();
        await tick();
      }
      if (dirty) render();
    },
    render,
    find: (id: string) => nodes.find((n) => n.props?.testID === id),
    hasButton: () => !!nodes.find((n) => n.props?.testID === 'draft-with-pi-button'),
    wrapper: () => nodes.find((n) => n.type === 'DraftWithPiButton'),
    value: () => nodes.find((n) => n.props?.testID === 'chat-composer-input')?.props.value,
    async type(text: string) { api.find('chat-composer-input').props.onChangeText(text); await api.flush(); },
    async tap() {
      const b = api.find('draft-with-pi-button');
      if (!b) throw new Error('Write w/ Pi button not found');
      const pending = b.props.onPress();
      await api.flush();
      return { pending };
    },
    async select(id: string) {
      const row = nodes.find((n) => n.type === 'Pressable' && n.key === id && n.props.onPress);
      if (!row) throw new Error('Conversation row not found: ' + id);
      row.props.onPress();
      render();
      await api.flush();
    },
    nodes: () => nodes,
    load,
    dispose() { for (const key of [...instances.keys()]) unmount(key); },
  };
  rootComponent = load(screen === 'messages' ? 'screens/web/WebMessagesScreen' : 'screens/web/WebChatScreen').default;
  return api;
}

beforeEach(() => {
  env = {
    user: { id: 'me', role: 'renter' },
    width: 1440,
    route: {},
    conversations: [conv('a'), conv('b')],
    groups: [],
    hostGroups: [],
    blocked: [],
    bidirectionalBlock: false,
    dbFail: {},
    matchOverrides: {},
    hostListings: [{ id: 'l1', is_active: true, is_paused: false, is_rented: false }],
    superRequests: [],
    subscribers: {},
    getMessages: vi.fn(async () => []),
    send: vi.fn(async () => { throw new Error('must not send'); }),
    draft: vi.fn(async () => ({ text: 'Hello from Pi', source: 'ai', autoSend: false, note: null })),
  };
});
afterEach(() => { app?.dispose(); app = null; });

async function mount() {
  app = createApp();
  await app.flush();
  return app;
}
function holdDraft() {
  const d = deferred();
  env.draft.mockImplementationOnce(() => d.promise);
  return async () => {
    d.resolve({ text: 'Late draft', source: 'ai', autoSend: false, note: null });
    await app.flush();
  };
}

describe('Write w/ Pi in the main Messages screen', () => {
  it('fills an empty roommate chat without sending, with the same inputs for the profile', async () => {
    await mount();
    expect(app.hasButton()).toBe(true);
    await app.tap();
    expect(env.draft).toHaveBeenCalledWith({ kind: 'roommate', myProfile: profile, otherFirstName: null, listing: null });
    expect(app.value()).toBe('Hello from Pi');
    expect(app.hasButton()).toBe(false);
    expect(app.find('draft-with-pi')).toBeTruthy();
    expect(env.send).not.toHaveBeenCalled();
  });

  it.each(['renter', 'host'])('uses the listing inputs for a %s', async (role) => {
    env.user = { id: 'me', role };
    env.conversations = [conv('a', { matchType: 'cold', listingId: 'l1', listingTitle: 'Sunny room' })];
    await mount();
    expect(app.hasButton()).toBe(true);
    await app.tap();
    expect(env.draft).toHaveBeenCalledWith({
      kind: 'host', myProfile: profile, otherFirstName: null, listing: { title: 'Sunny room' },
    });
    expect(app.value()).toBe('Hello from Pi');
    expect(env.send).not.toHaveBeenCalled();
  });

  it('shows the button in a mobile conversation and discards a draft when going back', async () => {
    env.width = 390;
    await mount();
    expect(app.hasButton()).toBe(false);
    await app.select('a');
    expect(app.hasButton()).toBe(true);
    const finish = holdDraft();
    await app.tap();
    app.find('chat-back').props.onPress();
    await app.flush();
    await finish();
    await app.select('a');
    expect(app.value()).toBe('');
    expect(app.hasButton()).toBe(true);
  });

  it('hides while the person has typed and keeps their text', async () => {
    await mount();
    await app.type('My own text');
    expect(app.hasButton()).toBe(false);
    expect(app.value()).toBe('My own text');
    await app.type('');
    expect(app.hasButton()).toBe(true);
    expect(env.draft).not.toHaveBeenCalled();
  });

  it('does not overwrite text typed while waiting, even if it was cleared again', async () => {
    await mount();
    let finish = holdDraft();
    await app.tap();
    await app.type('Typed meanwhile');
    await finish();
    expect(app.value()).toBe('Typed meanwhile');

    await app.type('');
    finish = holdDraft();
    await app.tap();
    await app.type('x');
    await app.type('');
    await finish();
    expect(app.value()).toBe('');
    expect(env.send).not.toHaveBeenCalled();
  });

  it.each([false, true])('discards a late draft after switching conversations (return to original: %s)', async (returnBack) => {
    await mount();
    const finish = holdDraft();
    await app.tap();
    await app.select('b');
    expect(app.hasButton()).toBe(true);
    if (returnBack) await app.select('a');
    await finish();
    expect(app.value()).toBe('');
    expect(app.hasButton()).toBe(true);
    await app.tap();
    expect(app.value()).toBe('Hello from Pi');
    expect(env.send).not.toHaveBeenCalled();
  });

  it('hides while messages load and shows only after an empty result', async () => {
    const d = deferred();
    env.getMessages = vi.fn(() => d.promise);
    await mount();
    expect(app.hasButton()).toBe(false);
    d.resolve([]);
    await app.flush();
    expect(app.hasButton()).toBe(true);

    const next = deferred();
    env.getMessages = vi.fn(() => next.promise);
    await app.select('b');
    expect(app.hasButton()).toBe(false);
    next.resolve([]);
    await app.flush();
    expect(app.hasButton()).toBe(true);
  });

  it('hides when messages fail to load', async () => {
    env.getMessages = vi.fn(async () => { throw new Error('Could not load messages'); });
    await mount();
    expect(app.hasButton()).toBe(false);
  });

  it('hides in a chat with messages and discards a draft if a message arrives', async () => {
    env.getMessages = vi.fn(async (id: string) => id === 'b'
      ? [{ id: 'm1', match_id: 'b', sender_id: 'other-b', content: 'Existing message', created_at: '2026-12-30T10:00:00Z' }]
      : []);
    await mount();
    const finish = holdDraft();
    await app.tap();
    env.subscribers.a({ id: 'm2', sender_id: 'other-a', content: 'Hi', created_at: '2026-12-30T10:00:00Z' });
    await app.flush();
    expect(app.hasButton()).toBe(false);
    await finish();
    expect(app.value()).toBe('');
    await app.select('b');
    expect(app.hasButton()).toBe(false);
  });

  it('ignores a slow message load from the previous conversation', async () => {
    const first = deferred();
    env.getMessages = vi.fn((id: string) => id === 'a' ? first.promise : Promise.resolve([
      { id: 'm1', match_id: 'b', sender_id: 'other-b', content: 'Existing', created_at: '2026-12-30T10:00:00Z' },
    ]));
    await mount();
    await app.select('b');
    first.resolve([]);
    await app.flush();
    expect(app.hasButton()).toBe(false);
  });

  it.each([
    ['support type', { matchType: 'support' }],
    ['support flag', { isSupportThread: true }],
    ['support participant', { participant: { id: '00000000-0000-0000-0000-000000000001', display_name: 'Support' } }],
    ['closed', { isClosed: true }],
    ['read-only', { readOnly: true }],
    ['group type', { matchType: 'group' }],
    ['missing participant', { participant: null }],
  ])('hides for %s', async (_name, extra) => {
    env.conversations = [conv('a', extra)];
    await mount();
    expect(app.find('chat-header')).toBeTruthy();
    expect(app.hasButton()).toBe(false);
  });

  it('hides for group chats and legacy host inquiry groups', async () => {
    env.conversations = [];
    env.groups = [conv('group-g1', { isGroup: true, groupId: 'g1', matchType: 'group' })];
    await mount();
    expect(app.find('chat-header')).toBeTruthy();
    expect(app.hasButton()).toBe(false);
    app.dispose();

    env.user = { id: 'me', role: 'host' };
    env.groups = [];
    env.hostGroups = [{ id: 'conv-interest-g2', participant: { id: 'renter2' }, listingId: 'l1' }];
    await mount();
    expect(app.find('chat-header')).toBeTruthy();
    expect(app.hasButton()).toBe(false);
  });

  it('hides chats with blocked participants', async () => {
    env.blocked = ['other-a'];
    env.conversations = [conv('a')];
    await mount();
    expect(app.hasButton()).toBe(false);
    app.dispose();

    env.blocked = [];
    env.bidirectionalBlock = true;
    await mount();
    expect(app.hasButton()).toBe(false);
  });

  it.each([
    ['closed match', { status: 'closed' }],
    ['closed timestamp', { closed_at: '2026-12-30T00:00:00Z' }],
    ['support match', { is_support_thread: true }],
  ])('checks the stored conversation: %s', async (_name, override) => {
    env.matchOverrides.a = override;
    await mount();
    expect(app.hasButton()).toBe(false);
  });

  it('waits for the eligibility check and hides if it fails', async () => {
    env.eligibilityWait = deferred();
    await mount();
    expect(app.hasButton()).toBe(false);
    env.eligibilityWait.resolve(null);
    await app.flush();
    expect(app.hasButton()).toBe(true);
    app.dispose();

    env.eligibilityWait = null;
    env.dbFail.blocked_users = true;
    await mount();
    expect(app.hasButton()).toBe(false);
  });

  it('hides when messaging is locked', async () => {
    env.locked = true;
    await mount();
    expect(app.hasButton()).toBe(false);
  });

  it('waits for host access and hides reply-only host chats', async () => {
    env.user = { id: 'me', role: 'host' };
    env.hostListingsWait = deferred();
    await mount();
    expect(app.hasButton()).toBe(false);
    env.hostListingsWait.resolve({ data: [], error: null });
    await app.flush();
    expect(app.hasButton()).toBe(false);
    expect(app.find('chat-reply-only')).toBeTruthy();
  });

  it('hides for host agents who cannot start a conversation', async () => {
    env.user = { id: 'me', role: 'host', hostType: 'agent' };
    await mount();
    expect(app.hasButton()).toBe(false);
    expect(app.find('chat-reply-only')).toBeTruthy();
  });

  it('hides after blocking or leaving the open conversation', async () => {
    env.width = 390;
    await mount();
    await app.select('a');
    const safety = app.nodes().find((n: any) => n.type === 'ConfirmDialog' && n.props?.title === 'Block Person a?');
    expect(safety).toBeTruthy();
    await safety.props.onConfirm();
    await app.flush();
    expect(app.hasButton()).toBe(false);
    app.dispose();

    env.conversations = [conv('a')];
    await mount();
    await app.select('a');
    const menu = app.nodes().find((n: any) => n.type === 'ThreadMenu');
    menu.props.items.find((i: any) => i.id === 'leave').onPress();
    await app.flush();
    const leave = app.nodes().filter((n: any) => n.type === 'ConfirmDialog' && !String(n.props?.title || '').startsWith('Block '))[0];
    await leave.props.onConfirm();
    await app.flush();
    expect(app.nodes().some((n: any) => n.type === 'Pressable' && n.key === 'a')).toBe(false);
    expect(app.find('chat-header')).toBeFalsy();
    expect(app.hasButton()).toBe(false);
  });

  it('hides when returning from a group until the direct chat reloads', async () => {
    env.groups = [conv('group-g1', {
      isGroup: true, groupId: 'g1', matchType: 'group', lastMessageAt: '2026-12-01T00:00:00Z',
    })];
    await mount();
    await app.select('group-g1');
    expect(app.hasButton()).toBe(false);
    const d = deferred();
    env.getMessages = vi.fn(() => d.promise);
    await app.select('a');
    expect(app.hasButton()).toBe(false);
    d.resolve([]);
    await app.flush();
    expect(app.hasButton()).toBe(true);
  });

  it('shares the same context rules with the standalone web chat', async () => {
    await mount();
    const shared = app.load('components/pi/WebChatPiDraft');
    expect(shared.webChatPiContext('l1', 'Sunny room', profile)).toEqual({
      kind: 'host', myProfile: profile, otherFirstName: null, listing: { title: 'Sunny room' },
    });
    expect(shared.webChatPiContext(null, null, profile)).toEqual({
      kind: 'roommate', myProfile: profile, otherFirstName: null, listing: null,
    });
    const source = fs.readFileSync(path.join(root, 'screens/web/WebChatScreen.tsx'), 'utf8');
    expect(source).toContain('webChatPiVisible(');
    expect(source).toContain('webChatPiContext(effectiveListingId, effectiveListingTitle, myPiProfile)');
    expect(source).toContain('useWebPiProfile(user?.id)');
  });
});
