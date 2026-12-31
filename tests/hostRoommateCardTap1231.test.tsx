import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  cursor: 0,
  slots: [] as any[],
  pendingEffects: [] as Array<() => void>,
  platform: 'web',
  width: 1440,
  reduced: false,
  listeners: {} as Record<string, Set<any>>,
  renters: [] as any[],
  swipes: [] as any[],
  incoming: [] as any[],
  matches: [] as any[],
  pan: null as any,
  animations: [] as any[],
  delay: null as null | Promise<void>,
  undoError: '',
  invite: vi.fn(),
  record: vi.fn(),
  undo: vi.fn(),
  announce: vi.fn(),
  shortlist: vi.fn(),
  remove: vi.fn(),
  superEnabled: false,
  prefMode: 'available',
  sent: [] as any[],
}));

vi.mock('react', async (importOriginal) => {
  const actual: any = await importOriginal();
  const same = (a: any[] | undefined, b: any[] | undefined) =>
    !!a && !!b && a.length === b.length && a.every((v, i) => Object.is(v, b[i]));
  const hooks = {
    useState: (init: any) => {
      const i = h.cursor++;
      const slots = h.slots;
      if (!(i in slots)) slots[i] = { value: typeof init === 'function' ? init() : init };
      return [slots[i].value, (v: any) => {
        slots[i].value = typeof v === 'function' ? v(slots[i].value) : v;
      }];
    },
    useRef: (init: any) => {
      const i = h.cursor++;
      if (!(i in h.slots)) h.slots[i] = { current: init };
      return h.slots[i];
    },
    useMemo: (fn: any, deps: any[]) => {
      const i = h.cursor++;
      if (!(i in h.slots) || !same(h.slots[i].deps, deps)) h.slots[i] = { value: fn(), deps };
      return h.slots[i].value;
    },
    useCallback: (fn: any, deps: any[]) => hooks.useMemo(() => fn, deps),
    useContext: (ctx: any) => ctx?._currentValue,
    useId: () => ':test-' + h.cursor++ + ':',
    useSyncExternalStore: (_subscribe: any, get: any) => get(),
    useLayoutEffect: (fn: any, deps?: any[]) => hooks.useEffect(fn, deps),
    useEffect: (fn: any, deps?: any[]) => {
      const i = h.cursor++;
      const prev = h.slots[i];
      if (!prev || !same(prev.deps, deps)) {
        const entry: any = { deps };
        h.slots[i] = entry;
        h.pendingEffects.push(() => {
          if (typeof prev?.cleanup === 'function') prev.cleanup();
          entry.cleanup = fn();
        });
      }
    },
  };
  return { ...actual, ...hooks, default: { ...actual.default, ...hooks } };
});

vi.mock('react-native', () => {
  class Value {
    v: number;
    constructor(v: number) { this.v = v; }
    setValue(v: number) { this.v = v; }
    stopAnimation() {}
    interpolate(c: any) { return c; }
  }
  const anim = (kind: string) => (value: Value, config: any) => ({
    start: (cb?: any) => {
      h.animations.push({ kind, from: value.v, ...config });
      value.setValue(config.toValue);
      cb?.({ finished: true });
    },
  });
  return {
    View: 'View', Text: 'Text', Pressable: 'Pressable', ScrollView: 'ScrollView',
    Modal: 'Modal', ActivityIndicator: 'ActivityIndicator', TextInput: 'TextInput',
    StyleSheet: { create: (s: any) => s },
    Platform: {
      get OS() { return h.platform; },
      select: (o: any) => o[h.platform] ?? o.default,
    },
    Animated: {
      View: 'Animated.View', Value, timing: anim('timing'), spring: anim('spring'),
      sequence: (items: any[]) => ({ start: () => items.forEach((item) => item.start()) }),
    },
    PanResponder: { create: (config: any) => { h.pan = config; return { panHandlers: {} }; } },
    useWindowDimensions: () => ({ width: h.width, height: 900 }),
    AccessibilityInfo: {
      isReduceMotionEnabled: async () => h.reduced,
      addEventListener: () => ({ remove() {} }),
      announceForAccessibility: (...a: any[]) => h.announce(...a),
    },
  };
});

const query = vi.hoisted(() => ({
  from: (table: string): any => {
    const q: any = {
      select: () => q, eq: () => q, neq: () => q, in: () => q, limit: () => q, order: () => q,
      or: (filter: string) => { q.filter = filter; return q; },
      then: (resolve: any, reject: any) => {
        let data: any[] = [];
        if (table === 'users') data = h.renters;
        if (table === 'interest_cards') data = [...h.swipes].reverse();
        if (table === 'matches') data = h.matches;
        return Promise.resolve({ data, error: null }).then(resolve, reject);
      },
      maybeSingle: () => {
        const other = h.matches.find((m) => q.filter?.includes('user_id_2.eq.' + m.user_id_2));
        return Promise.resolve({ data: other ?? null, error: null });
      },
    };
    return q;
  },
}));

vi.mock('../lib/supabase', () => ({ supabase: query, default: query }));
const reportMock = vi.hoisted(() => ({ report: vi.fn(), alert: vi.fn() }));
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'host', role: 'host' }, reportUser: reportMock.report }) }));
vi.mock('expo-image-picker', () => ({}));
vi.mock('../components/VectorIcons', () => ({ Feather: 'Feather' }));
vi.mock('../components/ThemedText', () => ({ ThemedText: 'Text' }));
vi.mock('../hooks/useTheme', () => ({ useTheme: () => ({ theme: {} }) }));
vi.mock('../contexts/ConfirmContext', () => ({ useConfirm: () => ({ confirm: async () => true, alert: reportMock.alert }) }));
vi.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: vi.fn() }) }));
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
vi.mock('@expo/vector-icons', () => ({ Feather: 'Feather', Ionicons: 'Ionicons' }));
vi.mock('react-native-svg', () => ({ default: 'Svg', Path: 'Path' }));
vi.mock('../components/HostRenterGender', () => ({ HostRenterGender: 'HostRenterGender' }));
vi.mock('../components/boost/BoostKit', () => ({ BoostedBadge: 'BoostedBadge' }));
vi.mock('../components/PrivateImage', () => ({ PrivateRNImage: 'Image', PrivateImage: 'Image' }));
vi.mock('../components/superMessage/SuperMessageComposerModal', () => ({ SuperMessageComposerModal: 'SuperMessageComposerModal' }));
vi.mock('../services/listingService', () => ({
  getMyListings: async () => [{ id: 'listing', title: 'Sunny room', neighborhood: 'Astoria', rent: 1200 }],
}));
vi.mock('../services/discoverService', () => ({
  getReceivedInterestCards: async () => h.incoming,
  recordSwipeAction: async (...args: any[]) => {
    h.record(...args);
    if (h.delay) await h.delay;
    const [sender, recipient, action] = args;
    const row = { id: 'swipe-' + recipient + '-' + h.swipes.length, sender_id: sender, recipient_id: recipient, action };
    h.swipes.push(row);
    if (action === 'like' && h.incoming.some((c) => c.sender_id === recipient)) {
      h.matches.push({ id: 'match-' + recipient, user_id_1: sender, user_id_2: recipient });
    }
    return row;
  },
  undoLastAction: async (...args: any[]) => {
    h.undo(...args);
    if (h.undoError) throw new Error(h.undoError);
    return h.swipes.pop();
  },
}));
vi.mock('../services/inviteToApplyService', () => ({ sendInvite: async (...a: any[]) => { h.invite(...a); } }));
vi.mock('../services/profileBoostService', () => ({ fetchLiveProfileBoostUserIds: async () => new Set() }));
vi.mock('../services/agentMatchmakerService', () => ({
  getShortlistedRenterIds: async () => [],
  addToShortlist: async (...a: any[]) => { h.shortlist(...a); },
  removeFromShortlist: async (...a: any[]) => { h.remove(...a); },
}));
vi.mock('../hooks/useVerificationStatuses', () => ({ useVerificationStatuses: () => ({}) }));
vi.mock('../services/superMessageService', () => ({ listMySentSuperMessages: async () => h.sent }));
vi.mock('../services/hostDeckMessagePrefs', async () => {
  const actual: any = await vi.importActual('../services/hostDeckMessagePrefs');
  return {
    ...actual,
    fetchHostDeckMessagePrefs: async (ids: string[]) => {
      if (!h.superEnabled || h.prefMode === 'error') return actual.emptyHostDeckMessagePrefs(false);
      return {
        known: true,
        knownIds: new Set(ids),
        openToHostIds: new Set(h.prefMode === 'available' ? ids : []),
        optedOutIds: new Set(h.prefMode === 'opted_out' ? ids : []),
      };
    },
  };
});
vi.mock('../hooks/useMonetizationFlags', () => ({ useMonetizationFlags: () => ({ superMessageEnabled: h.superEnabled }) }));
vi.mock('../services/liveInHostGenderService', () => ({ filterHostDeckCandidateIds: async (_: string, ids: string[]) => ids }));

import { HostRoommatesDeckD3 } from '../components/host/HostRoommatesDeckD3';

let tree: any;
const childStores = new WeakMap<object, Map<string, any[]>>();
let renderedToasts = new Set<string>();
function expand(node: any, root: any[]): any {
  if (Array.isArray(node)) return node.map((n) => expand(n, root));
  if (!node || typeof node !== 'object') return node;
  if (typeof node.type === 'function' && /^(Deck|HostDeck|ReportBlockModal$|ReportFailure$|RoommateCard$|GroupCard$|SharedFitStrip$|CardDetails$|Top$|Stack$)/.test(node.type.name)) {
    let stores = childStores.get(root);
    if (!stores) { stores = new Map(); childStores.set(root, stores); }
    const id = [node.type.name, node.props?.testID, node.props?.rowTestID, node.props?.direction, node.key].join(':');
    if (!stores.has(id)) {
      const slots: any[] = [];
      stores.set(id, slots);
      childStores.set(slots, stores);
    }
    const slots = stores.get(id)!;
    if (node.type.name === 'DeckToast') renderedToasts.add(id);
    const previousSlots = h.slots;
    const previousCursor = h.cursor;
    let rendered: any;
    try {
      h.slots = slots;
      h.cursor = 0;
      rendered = node.type(node.props);
    } finally {
      h.slots = previousSlots;
      h.cursor = previousCursor;
    }
    return expand(rendered, root);
  }
  if (!node.props) return node;
  if (node.type === 'Modal' && node.props.visible === false) {
    // Hidden modals retain their wrapper, but their content is not interactive.
    return node.props.children && allRaw(node.props.children).some((n: any) => n.props?.testID === 'host-shortlist-sheet')
      ? { ...node, props: { ...node.props, children: null } }
      : { ...node, props: { ...node.props, children: expand(node.props.children, root) } };
  }
  const props = { ...node.props, children: expand(node.props.children, root) };
  return { ...node, props };
}
function allRaw(node: any): any[] {
  if (Array.isArray(node)) return node.flatMap(allRaw);
  if (!node || typeof node !== 'object') return [];
  return [node, ...allRaw(node.props?.children)];
}
function render() {
  for (let n = 0; n < 3; n++) {
    h.cursor = 0;
    const root = HostRoommatesDeckD3({ useWebRoutes: h.platform === 'web' });
    renderedToasts = new Set();
    tree = expand(root, h.slots);
    const stores = childStores.get(h.slots);
    for (const [id, slots] of stores ?? []) {
      if (id.startsWith('DeckToast:') && !renderedToasts.has(id)) {
        for (const slot of slots) if (typeof slot?.cleanup === 'function') slot.cleanup();
        stores!.delete(id);
      }
    }
    h.pendingEffects.splice(0).forEach((e) => e());
  }
  return tree;
}
async function flush() {
  for (let n = 0; n < 8; n++) {
    await new Promise((r) => setTimeout(r, 0));
    render();
  }
  return tree;
}
function all(node: any): any[] {
  if (Array.isArray(node)) return node.flatMap(all);
  if (!node || typeof node !== 'object') return [];
  return [node, ...all(node.props?.children)];
}
function find(id: string) { return all(render()).find((n) => n.props?.testID === id); }
function text(node: any): string {
  if (Array.isArray(node)) return node.map(text).join('');
  if (node == null || typeof node === 'boolean') return '';
  if (typeof node !== 'object') return String(node);
  return text(node.props?.children);
}
function name() { return text(find('host-card-name')); }
function profileOpen() {
  return all(render()).some((n) => n.type === 'Modal' && n.props.visible &&
    all(n).some((c) => c.props?.testID === 'host-renter-profile-modal'));
}
function profileModal() {
  return all(render()).find((n) => n.type === 'Modal' &&
    all(n).some((c) => c.props?.testID === 'host-renter-profile-modal'));
}
function press(id: string) {
  const el = find(id);
  expect(el, id).toBeTruthy();
  if (!el.props.disabled) return el.props.onPress({ stopPropagation() {} });
}
function key(k: string, target: any = { tagName: 'BODY' }) {
  for (const fn of h.listeners.keydown ?? []) fn({ key: k, target, preventDefault() {} });
}
function person(id: string, first: string) {
  return {
    id, role: 'renter', first_name: first, display_name: first + ' X.', accept_agent_offers: true,
    neighborhood: 'Astoria', bio: 'Hello from ' + first,
    profile: { photos: ['https://example.com/1.jpg', 'https://example.com/2.jpg'], budget_min: 1000, budget_max: 1500 },
  };
}
async function mount(platform = 'web', width = 1440) {
  h.platform = platform;
  h.width = width;
  return flush();
}

beforeEach(() => {
  h.cursor = 0; h.slots = []; h.pendingEffects = []; h.platform = 'web'; h.width = 1440;
  h.reduced = false; h.listeners = {}; h.swipes = []; h.incoming = []; h.matches = [];
  h.animations = []; h.delay = null; h.undoError = ''; h.pan = null;
  for (const fn of [h.invite, h.record, h.undo, h.announce, h.shortlist, h.remove]) fn.mockReset();
  h.superEnabled = false; h.prefMode = 'available'; h.sent = [];
  h.renters = [person('r1', 'Iris'), person('r2', 'Alex'), person('r3', 'Jordan')];
  vi.stubGlobal('window', {
    addEventListener: (type: string, fn: any) => { (h.listeners[type] ??= new Set()).add(fn); },
    removeEventListener: (type: string, fn: any) => { h.listeners[type]?.delete(fn); },
    matchMedia: () => ({ matches: h.reduced, addEventListener() {}, removeEventListener() {} }),
  });
});
afterEach(() => {
  for (const slot of h.slots) if (typeof slot?.cleanup === 'function') slot.cleanup();
  for (const slots of childStores.get(h.slots)?.values() ?? [])
    for (const slot of slots) if (typeof slot?.cleanup === 'function') slot.cleanup();
  vi.unstubAllGlobals();
});

describe('Host roommate card opens the profile', () => {
  it.each([['web', 390], ['web', 1440], ['ios', 390], ['android', 390]])(
    'opens and closes the existing host profile on %s at %i', async (platform, width) => {
      await mount(platform as string, width as number);
      const card = find('host-roommate-r1-card');
      expect(card.props.role).toBe('button');
      expect(card.props.accessibilityRole).toBe('button');
      expect(card.props.accessibilityLabel).toBe("Open Iris's profile");
      expect(text(find('host-card-view-full-profile'))).toBe('View full profile');
      expect(all(card).some((n) => n.props?.testID === 'host-card-view-full-profile')).toBe(true);
      expect(profileOpen()).toBe(false);
      press('host-roommate-r1-card');
      expect(profileOpen()).toBe(true);
      expect(text(find('host-renter-profile-modal'))).toContain('Hello from Iris');
      const sheet = [].concat(find('host-renter-profile-modal').props.style).filter(Boolean) as any[];
      if (platform === 'web' && width === 1440) expect(sheet.some((s) => s.width === 480 && s.height === '100%')).toBe(true);
      else expect(sheet.some((s) => s.height === '100%')).toBe(true);
      profileModal().props.onRequestClose();
      expect(profileOpen()).toBe(false);
      expect(h.record).not.toHaveBeenCalled();
    });

  it('changes photos without opening the profile', async () => {
    await mount();
    const next = all(render()).find((n) => n.props?.accessibilityLabel === 'Next photo');
    let stopped = false;
    next.props.onPress({ stopPropagation: () => { stopped = true; } });
    expect(stopped).toBe(true);
    expect(text(find('host-roommate-r1-card'))).toContain('2/2');
    key('Enter', { tagName: 'DIV', closest: () => ({}) });
    expect(profileOpen()).toBe(false);
  });

  it.each(['ios', 'android'])('opens the profile with an upward swipe on %s', async (platform) => {
    await mount(platform, 390);
    expect(h.pan.onMoveShouldSetPanResponder(null, { dx: 2, dy: -80 })).toBe(true);
    h.pan.onPanResponderRelease(null, { dx: 2, dy: -80 });
    expect(profileOpen()).toBe(true);
    profileModal().props.onRequestClose();
    expect(profileOpen()).toBe(false);
    expect(h.record).not.toHaveBeenCalled();
  });
});

describe('Host deck actions and undo', () => {
  it('shows Pass, Undo, Like in order and disables Undo at the start', async () => {
    await mount();
    const row = find('host-roommates-actions');
    expect(all(row).filter((n) => n.type === 'Pressable').map((n) => n.props.testID))
      .toEqual(['host-deck-pass-btn', 'host-deck-undo-btn', 'host-deck-like-btn']);
    expect(text(row)).toBe('PassUndoLike');
    expect(find('host-deck-profile-btn')).toBeUndefined();
    expect(find('host-deck-undo-btn').props.disabled).toBe(true);
    expect(find('host-deck-undo-btn').props['aria-disabled']).toBe(true);
    expect(text(find('host-roommates-actions'))).not.toContain('Shortlist');
  });

  it('Like advances immediately, saves a private like without a toast, and can be undone once', async () => {
    await mount();
    let release!: () => void;
    h.delay = new Promise<void>((r) => { release = r; });
    const timers = vi.spyOn(globalThis, 'setTimeout');
    press('host-deck-like-btn');
    expect(name()).toBe('Alex');
    expect(h.record).toHaveBeenCalledTimes(1);
    expect(h.record.mock.calls[0].slice(0, 3)).toEqual(['host', 'r1', 'like']);
    expect(find('host-like-undo-toast')).toBeUndefined();
    expect(timers.mock.calls.some((c) => c[1] === 5000)).toBe(false);
    timers.mockRestore();

    release();
    await flush();
    expect(h.invite).not.toHaveBeenCalled();
    expect(find('host-deck-undo-btn').props.disabled).toBe(false);

    h.animations = [];
    await press('host-deck-undo-btn');
    await flush();
    expect(name()).toBe('Iris');
    expect(h.swipes).toEqual([]);
    expect(h.animations).toContainEqual(expect.objectContaining({ from: 480, toValue: 0, duration: 200 }));
    expect(find('host-deck-undo-btn').props.disabled).toBe(true);
    expect(text(render())).toContain('Restored Iris');

    await press('host-deck-undo-btn');
    expect(h.undo).toHaveBeenCalledTimes(1);
  });

  it('undoes only the last Pass and restores that card from the left', async () => {
    await mount('ios', 390);
    press('host-deck-like-btn');
    press('host-deck-pass-btn');
    expect(name()).toBe('Jordan');
    await flush();
    expect(h.swipes.map((x) => [x.recipient_id, x.action])).toEqual([['r1', 'like'], ['r2', 'pass']]);
    expect(find('host-like-undo-toast')).toBeUndefined();

    h.animations = [];
    await press('host-deck-undo-btn');
    await flush();
    expect(name()).toBe('Alex');
    expect(h.swipes.map((x) => [x.recipient_id, x.action])).toEqual([['r1', 'like']]);
    expect(h.animations).toContainEqual(expect.objectContaining({ from: -390, toValue: 0, duration: 200 }));
    expect(h.announce).toHaveBeenCalledWith('Restored Alex');
    expect(find('host-deck-undo-btn').props.disabled).toBe(true);
  });

  it('fades the restored card when reduced motion is enabled', async () => {
    h.reduced = true;
    await mount('android', 390);
    press('host-deck-pass-btn');
    await flush();
    h.animations = [];
    await press('host-deck-undo-btn');
    await flush();
    expect(name()).toBe('Iris');
    expect(h.animations).toEqual([expect.objectContaining({ from: 0, toValue: 1, duration: 200 })]);
  });

  it('keeps Undo available after passing the last card', async () => {
    h.renters = [person('r1', 'Iris')];
    await mount();
    press('host-deck-pass-btn');
    await flush();
    expect(find('host-roommates-empty')).toBeTruthy();
    expect(find('host-deck-undo-btn').props.disabled).toBe(false);
    await press('host-deck-undo-btn');
    await flush();
    expect(name()).toBe('Iris');
  });

  it('sends an invite only for a mutual like and disables Undo afterwards', async () => {
    h.incoming = [{ sender_id: 'r1', action: 'like' }];
    await mount();
    press('host-deck-like-btn');
    expect(name()).toBe('Alex');
    await flush();
    expect(find('host-mutual-match-screen')).toBeTruthy();
    expect(h.invite).toHaveBeenCalledTimes(1);
    expect(h.invite).toHaveBeenCalledWith('r1', 'listing');
    const keep = all(render()).find((n) => n.props?.testID === 'host-match-keep-browsing');
    keep.props.onPress();
    expect(find('host-deck-undo-btn').props.disabled).toBe(true);
    key('z');
    await flush();
    expect(h.undo).not.toHaveBeenCalled();
    expect(name()).toBe('Alex');
  });

  it('disables Undo when a private like turns out to be mutual', async () => {
    await mount();
    h.incoming = [{ sender_id: 'r1', action: 'like' }];
    press('host-deck-like-btn');
    await flush();
    expect(find('host-mutual-match-screen')).toBeTruthy();
    all(render()).find((n) => n.props?.testID === 'host-match-keep-browsing').props.onPress();
    expect(find('host-deck-undo-btn').props.disabled).toBe(true);
    expect(h.invite).toHaveBeenCalledTimes(1);
  });

  it('does not report a restored card when the server refuses Undo', async () => {
    await mount();
    press('host-deck-pass-btn');
    await flush();
    h.undoError = 'You can only undo your last swipe within 30 minutes.';
    await press('host-deck-undo-btn');
    await flush();
    expect(name()).toBe('Alex');
    expect(text(find('host-roommates-notice'))).toContain('Could not undo.');
  });

  it('does not undo a different swipe made elsewhere', async () => {
    await mount();
    press('host-deck-pass-btn');
    await flush();
    h.swipes.push({ id: 'other', sender_id: 'host', recipient_id: 'someone-else', action: 'like' });
    await press('host-deck-undo-btn');
    await flush();
    expect(h.undo).not.toHaveBeenCalled();
    expect(name()).toBe('Alex');
  });

  it('supports the desktop keyboard shortcuts', async () => {
    await mount();
    expect(text(render())).toContain('← Pass · Z Undo · S Super · → Like · B Save · Enter Profile');
    key('ArrowUp');
    expect(profileOpen()).toBe(true);
    key('Escape');
    expect(profileOpen()).toBe(false);
    key('Enter');
    expect(profileOpen()).toBe(true);
    key('Escape');

    key('ArrowLeft');
    await flush();
    expect(name()).toBe('Alex');
    key('z');
    await flush();
    expect(name()).toBe('Iris');
    key('ArrowRight');
    await flush();
    expect(name()).toBe('Alex');
    expect(h.swipes.map((x) => [x.recipient_id, x.action])).toEqual([['r1', 'like']]);
    expect(h.shortlist).not.toHaveBeenCalled();
  });
});

describe('Shared host card, Super and private Shortlist', () => {
  const ids = (id: string) => all(find(id)).filter((n) => n.type === 'Pressable').map((n) => n.props.testID);

  it.each([['web', 390], ['web', 1440], ['web', 320], ['ios', 390], ['android', 390]])(
    'shows the same equal-sized action row on %s at %i in the deck and profile', async (platform, width) => {
      h.superEnabled = true;
      await mount(platform as string, width as number);
      expect(ids('host-roommates-actions')).toEqual(['host-deck-pass-btn', 'host-deck-undo-btn', 'host-deck-super-btn', 'host-deck-like-btn']);
      const circles = (id: string) => all(find(id)).filter((n) => n.type === 'View')
        .map((n) => Object.assign({}, ...[n.props.style].flat(4).filter(Boolean)))
        .filter((s: any) => s.width && s.width === s.height && s.borderRadius === s.width / 2)
        .map((s: any) => s.width);
      const expected = width === 320 ? 56 : 60;
      expect(new Set(circles('host-roommates-actions'))).toEqual(new Set([expected]));
      const rowStyle = find('host-roommates-actions').props.style.flat(4).filter(Boolean);
      expect(Object.assign({}, ...rowStyle).columnGap).toBe(width === 320 ? 12 : 24);
      press('host-roommate-r1-card');
      expect(ids('host-profile-footer')).toEqual(['host-profile-pass-btn', 'host-profile-undo-btn', 'host-profile-super-btn', 'host-profile-like-btn']);
      expect(new Set(circles('host-profile-footer'))).toEqual(new Set([52]));
      expect(all(find('host-renter-profile-modal')).some((n) => n.props?.testID === 'host-profile-shortlist-btn')).toBe(true);
      if (platform === 'web') key('s'); else press('host-profile-super-btn');
      await flush();
      expect(all(render()).some((n) => n.type === 'SuperMessageComposerModal' && n.props.visible && n.props.recipientUserId === 'r1' && n.props.openPacksWhenNoCredits)).toBe(true);
    });

  it('explains unavailable Super and hides Super for opted-out or unknown renters', async () => {
    h.superEnabled = true;
    h.prefMode = 'unavailable';
    await mount();
    expect(find('host-deck-super-btn').props['aria-disabled']).toBe(true);
    press('host-deck-super-btn');
    await flush();
    expect(text(find('host-super-notice'))).toBe('Super is available when a renter likes your listing or is open to host messages.');
    expect(all(render()).some((n) => n.type === 'SuperMessageComposerModal' && n.props.visible)).toBe(false);

    for (const mode of ['opted_out', 'error']) {
      for (const slot of h.slots) if (typeof slot?.cleanup === 'function') slot.cleanup();
      h.slots = []; h.pendingEffects = []; h.prefMode = mode;
      await mount();
      expect(ids('host-roommates-actions')).toEqual(['host-deck-pass-btn', 'host-deck-undo-btn', 'host-deck-like-btn']);
      expect(Object.assign({}, ...find('host-roommates-actions').props.style.flat(4).filter(Boolean)).columnGap).toBe(40);
    }
  });

  it('shows a sent Super and opens its pending message', async () => {
    h.superEnabled = true;
    h.sent = [{ id: 's1', recipientUserId: 'r1', status: 'delivered', matchId: null, note: 'Hello Iris', listingId: 'listing' }];
    await mount();
    expect(find('host-deck-super-btn').props.accessibilityLabel).toBe('Super message sent to Iris');
    expect(text(find('host-roommates-actions'))).toContain('Super sent');
    press('host-deck-super-btn');
    await flush();
    expect(text(find('host-pending-super-message'))).toContain('Hello Iris');
    expect(h.record).not.toHaveBeenCalled();
  });

  it.each([['web', 390], ['web', 1440], ['ios', 390], ['android', 390]])(
    'saves privately without opening or advancing on %s at %i', async (platform, width) => {
      await mount(platform as string, width as number);
      if (width !== 1440) {
        press('host-shortlist-chip');
        expect(text(find('host-shortlist-sheet'))).toContain('Save renters you want to come back to. Tap the bookmark on any card.');
        all(render()).find((n) => n.props?.accessibilityLabel === 'Close Shortlist').props.onPress();
      } else {
        expect(text(find('host-shortlist-rail'))).toContain('Save renters you want to come back to. Tap the bookmark on any card.');
      }
      const bookmark = find('host-card-shortlist-btn');
      expect(bookmark.props.accessibilityLabel).toBe('Save Iris to Shortlist');
      expect(bookmark.props['aria-pressed']).toBe(false);
      expect(all(find('host-roommate-r1-card')).some((n) => n.props?.testID === 'host-card-shortlist-btn')).toBe(false);
      const stop = vi.fn();
      await bookmark.props.onPress({ stopPropagation: stop });
      await flush();
      expect(stop).toHaveBeenCalled();
      expect(h.shortlist).toHaveBeenCalledWith('host', 'r1', 'listing');
      expect(profileOpen()).toBe(false);
      expect(name()).toBe('Iris');
      expect(h.record).not.toHaveBeenCalled();
      expect(h.invite).not.toHaveBeenCalled();
      expect(find('host-card-shortlist-btn').props['aria-pressed']).toBe(true);
      expect(find('host-card-shortlist-btn').props.accessibilityLabel).toBe('Remove Iris from Shortlist');
      expect(text(find('host-shortlist-toast'))).toBe('Saved to Shortlist · View');

      press(width === 1440 ? 'host-shortlist-see-all' : 'host-shortlist-chip');
      expect(find('host-shortlist-row-r1')).toBeTruthy();
      press('host-shortlist-open-r1');
      expect(profileOpen()).toBe(true);
      press('host-profile-shortlist-btn');
      await flush();
      expect(h.remove).toHaveBeenCalledWith('host', 'r1');
      expect(find('host-shortlist-toast')).toBeUndefined();
      expect(find('host-card-shortlist-btn').props['aria-pressed']).toBe(false);
    });

  it('toggles with B, expires the save toast after three seconds, and likes from the saved list', async () => {
    await mount();
    const timers = vi.spyOn(globalThis, 'setTimeout');
    key('b');
    await flush();
    expect(h.shortlist).toHaveBeenCalledTimes(1);
    const toastTimer = timers.mock.calls.find((c) => c[1] === 3000);
    timers.mockRestore();
    expect(toastTimer).toBeTruthy();
    (toastTimer![0] as () => void)();
    expect(find('host-shortlist-toast')).toBeUndefined();

    press('host-shortlist-see-all');
    press('host-shortlist-like-r1');
    await flush();
    expect(h.record).toHaveBeenCalledTimes(1);
    expect(h.invite).not.toHaveBeenCalled();

    key('b');
    await flush();
    expect(find('host-card-shortlist-btn').props['aria-pressed']).toBe(true);
    key('b');
    await flush();
    expect(find('host-card-shortlist-btn').props['aria-pressed']).toBe(false);
  });

  it('does not animate saved bookmarks with reduced motion and restores state if saving fails', async () => {
    h.reduced = true;
    await mount();
    h.animations = [];
    press('host-card-shortlist-btn');
    await flush();
    expect(h.animations.some((a) => a.toValue === 1.15)).toBe(false);
    press('host-card-shortlist-btn');
    await flush();

    h.shortlist.mockImplementation(() => { throw new Error('failed'); });
    press('host-card-shortlist-btn');
    await flush();
    expect(find('host-card-shortlist-btn').props['aria-pressed']).toBe(false);
    expect(find('host-shortlist-toast')).toBeUndefined();
    expect(text(find('host-roommates-notice'))).toContain('Could not update shortlist');
  });
});

describe('Host profile report', () => {
  beforeEach(() => { reportMock.report.mockReset(); reportMock.alert.mockReset(); });

  function openReport() {
    press('host-roommate-r1-card');
    const profile = find('host-renter-profile-modal');
    const more = all(profile).find((n) => n.props?.accessibilityLabel === 'More options');
    expect(more).toBeTruthy();
    expect(all(profile).some((n) => n.props?.testID === 'deck-profile-report')).toBe(false);
    more.props.onPress();
    for (const id of ['deck-profile-share', 'deck-profile-report', 'deck-profile-block']) expect(find(id), id).toBeTruthy();
    press('deck-profile-report');
  }

  it.each(['failure', 'success'])('waits for the saved report and handles %s', async (mode) => {
    await mount('web', 390);
    openReport();
    const footerReport = () => {
      render();
      return all(tree);
    };
    let nodes = footerReport();
    const initial = nodes.find((n) => n.type === 'Pressable' && typeof n.props.accessibilityLabel === 'string' && /^Report /i.test(n.props.accessibilityLabel) && n.props.accessibilityHint);
    expect(initial).toBeTruthy();
    initial.props.onPress();
    nodes = footerReport();
    const submit = () => footerReport().find((n) => n.type === 'Pressable' && text(n).includes('Submit Report'));
    const radios = nodes.filter((n) => n.type === 'Pressable' && (n.props.accessibilityRole === 'radio' || n.props.accessibilityState?.checked !== undefined));
    expect(radios.length).toBeGreaterThan(0);
    radios[0].props.onPress();

    let resolve!: () => void;
    let reject!: (e: Error) => void;
    reportMock.report.mockImplementation(() => new Promise<void>((res, rej) => { resolve = res; reject = rej; }));
    const pending = submit().props.onPress();
    await flush();
    expect(reportMock.report).toHaveBeenCalledTimes(1);
    expect(reportMock.report.mock.calls[0][0]).toBe('r1');
    expect(reportMock.alert).not.toHaveBeenCalled();
    expect(submit().props.disabled).toBe(true);

    if (mode === 'failure') reject(new Error('Database unavailable'));
    else resolve();
    await pending;
    await flush();
    const inlineFailure = find('report-failure');
    if (mode === 'failure' && inlineFailure) {
      expect(reportMock.alert).not.toHaveBeenCalled();
      expect(text(inlineFailure)).toContain('Report not sent');
      const retry = find('report-retry');
      expect(retry).toBeTruthy();
      reportMock.report.mockImplementation(async () => undefined);
      await retry.props.onPress();
      await flush();
      expect(reportMock.report).toHaveBeenCalledTimes(2);
      return;
    }
    expect(reportMock.alert).toHaveBeenCalledTimes(1);
    expect(reportMock.alert.mock.calls[0][0].title).toBe(mode === 'failure' ? 'Report not sent' : 'Report Submitted');
    if (mode === 'failure') expect(submit()).toBeTruthy();
    else expect(submit()).toBeUndefined();
  });
});
