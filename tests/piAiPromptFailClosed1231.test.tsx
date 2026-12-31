import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import React from 'react';

const h = vi.hoisted(() => {
  let current = '';
  const states = new Map<string, any>();
  const get = () => {
    if (!states.has(current)) states.set(current, { cursor: 0, slots: [] as any[] });
    return states.get(current);
  };
  return {
    states,
    effects: [] as Array<() => void>,
    platform: 'ios',
    select(id: string) { current = id; },
    slot(init: () => any) {
      const s = get();
      const i = s.cursor++;
      if (!(i in s.slots)) s.slots[i] = init();
      return { s, i };
    },
    get,
    rpc: vi.fn(),
    tracking: vi.fn(),
    user: { id: 'u1', role: 'renter' } as any,
    storage: new Map<string, string>(),
    storageReadFails: false,
  };
});

vi.mock('react', async (importOriginal) => {
  const actual: any = await importOriginal();
  const hooks = {
    useState: (init: any) => {
      const { s, i } = h.slot(() => typeof init === 'function' ? init() : init);
      return [s.slots[i], (v: any) => { s.slots[i] = typeof v === 'function' ? v(s.slots[i]) : v; }];
    },
    useRef: (init: any) => { const { s, i } = h.slot(() => ({ current: init })); return s.slots[i]; },
    useMemo: (fn: any) => {
      // Keep a stable value per component; the toast is the only memoized value here.
      const { s, i } = h.slot(() => ({ initialized: false, value: null }));
      const value = fn();
      if (!s.slots[i].initialized || (!!s.slots[i].value !== !!value)) s.slots[i] = { initialized: true, value };
      return s.slots[i].value;
    },
    useEffect: (fn: any, deps?: any[]) => {
      const s = h.get();
      const i = s.cursor++;
      const prev = s.slots[i];
      if (!prev || !deps || deps.some((d, j) => !Object.is(d, prev.deps?.[j]))) {
        const next: any = { deps, cleanup: undefined };
        s.slots[i] = next;
        h.effects.push(() => {
          prev?.cleanup?.();
          const c = fn();
          if (typeof c === 'function') next.cleanup = c;
        });
      }
    },
  };
  return { ...actual, ...hooks, default: { ...actual.default, ...hooks } };
});
vi.mock('react-native', () => ({
  Platform: { get OS() { return h.platform; } },
  View: 'View', Text: 'Text', Pressable: 'Pressable', Modal: 'Modal', ActivityIndicator: 'ActivityIndicator',
  StyleSheet: { create: (s: any) => s, absoluteFill: { position: 'absolute' } },
  useWindowDimensions: () => ({ width: 390, height: 844 }),
}));
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (k: string) => {
      if (h.storageReadFails) throw new Error('storage unavailable');
      return h.storage.get(k) ?? null;
    },
    setItem: async (k: string, v: string) => { h.storage.set(k, v); },
  },
}));
vi.mock('@expo/vector-icons', () => ({ Feather: 'Feather' }));
vi.mock('../lib/supabase', () => ({ supabase: { rpc: (...args: any[]) => h.rpc(...args) } }));
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ user: h.user }) }));
vi.mock('../utils/piProfileTracking', () => ({ setPiProfileTrackingEnabled: (...args: any[]) => h.tracking(...args) }));
vi.mock('../components/PiNoticeBanner', () => ({ default: 'PiNoticeBanner' }));
vi.mock('../components/NotificationToast', () => ({ NotificationToast: 'NotificationToast' }));

import PiProfileOverlays, { PI_AI_SAVE_FAILED_MESSAGE } from '../components/PiProfileOverlays';
import PiAiSummaryPromptModal from '../components/PiAiSummaryPromptModal';
import { getMyPiProfileSettings } from '../services/piProfileService';
import { PI_AI_PROMPT_SNOOZE_MS, piAiPromptSnoozeKey, _resetPiAiPromptSnoozeSessionForTests } from '../utils/piAiPromptSnooze';

const unanswered = {
  pi_learning_enabled: true,
  pi_ai_summary_allowed: null,
  pi_chat_learning_opt_in: false,
  effective_date: '2027-01-13T05:00:00Z',
  collection_active: true,
};
const AFTER = '2027-01-13T05:00:00Z';
const BEFORE = '2027-01-13T04:59:59Z';

function unmount(id: string) {
  const s = h.states.get(id);
  if (!s) return;
  for (const slot of s.slots) slot?.cleanup?.();
  h.states.delete(id);
}
function render(id: string, component: (p: any) => any, props: any): any {
  h.select(id);
  h.get().cursor = 0;
  const tree = component(props);
  h.effects.splice(0).forEach((e) => e());
  return tree;
}
function find(node: any, pred: (n: any) => boolean): any[] {
  if (Array.isArray(node)) return node.flatMap((n) => find(n, pred));
  if (!node || typeof node !== 'object') return [];
  return [...(pred(node) ? [node] : []), ...find(node.props?.children, pred)];
}
const flush = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };

function screen() {
  const overlay = render('overlay', PiProfileOverlays, { waitingOnGate: false, onOpenPrivacyPolicy: () => {} });
  const child = find(overlay, (n) => n.type === PiAiSummaryPromptModal)[0];
  let modal: any = null;
  if (child) modal = render('modal', PiAiSummaryPromptModal, child.props);
  else unmount('modal');
  const toast = find(overlay, (n) => n.type === 'NotificationToast')[0] ?? null;
  return { overlay, modal, toast, open: !!modal?.props.visible };
}
async function load() {
  screen();
  await flush();
  screen();
  return screen();
}
const byId = (tree: any, id: string) => {
  const n = find(tree, (x) => x.props?.testID === id)[0];
  if (!n) throw new Error('Missing ' + id);
  return n;
};
const saves = () => h.rpc.mock.calls.filter(([name]) => name === 'set_pi_ai_summary_allowed');

describe.each(['ios', 'android', 'web'])('Pi AI summary prompt fails closed (%s)', (platform) => {
  let readResult: () => any;
  let saveResult: () => any;

  beforeEach(() => {
    unmount('modal'); unmount('overlay');
    h.states.clear(); h.effects = [];
    h.storage.clear(); h.storageReadFails = false;
    _resetPiAiPromptSnoozeSessionForTests();
    h.platform = platform;
    h.user = { id: 'u1', role: 'renter' };
    h.tracking.mockReset();
    readResult = () => ({ data: unanswered, error: null });
    saveResult = () => ({ data: null, error: null });
    h.rpc.mockReset();
    h.rpc.mockImplementation(async (name: string) => {
      if (name === 'get_my_pi_profile_settings') return readResult();
      if (name === 'set_pi_ai_summary_allowed') return saveResult();
      throw new Error('Unexpected RPC ' + name);
    });
    vi.useFakeTimers();
    vi.setSystemTime(new Date(AFTER));
  });
  afterEach(() => {
    unmount('modal'); unmount('overlay');
    vi.useRealTimers();
  });

  it.each([
    ['PGRST202 missing function', () => ({ data: null, error: { code: 'PGRST202', message: 'Could not find the function' } })],
    ['another returned error', () => ({ data: unanswered, error: { code: 'XX000', message: 'server error' } })],
    ['thrown network error', () => { throw new Error('Failed to fetch'); }],
    ['rejected promise', () => Promise.reject(new Error('offline'))],
    ['empty data', () => ({ data: null, error: null })],
    ['malformed data', () => ({ data: { pi_learning_enabled: true }, error: null })],
  ])('renders nothing when reading settings fails: %s', async (_name, result) => {
    readResult = result as any;
    const settings = await getMyPiProfileSettings();
    expect(settings.available).toBe(false);
    expect(settings.piLearningEnabled).toBe(false);
    expect(settings.collectionActive).toBe(false);
    const s = await load();
    expect(s.overlay).toBeNull();
    expect(s.open).toBe(false);
    expect(h.tracking).toHaveBeenLastCalledWith(false);
    expect(saves()).toHaveLength(0);
  });

  it('renders nothing before settings have loaded', () => {
    readResult = () => new Promise(() => {});
    expect(screen().overlay).toBeNull();
  });

  it.each([
    ['December 31, 2026', '2026-12-31T10:45:00Z'],
    ['January 12, 2027 New York time', '2027-01-13T02:00:00Z'],
    ['one second before January 13 in New York', BEFORE],
  ])('never shows the prompt before launch: %s', async (_name, time) => {
    vi.setSystemTime(new Date(time));
    const s = await load();
    expect(s.open).toBe(false);
  });

  it('shows the prompt at midnight January 13, 2027 New York time when settings are available', async () => {
    const s = await load();
    expect((await getMyPiProfileSettings()).available).toBe(true);
    expect(s.open).toBe(true);
  });

  it.each([true, false])('does not ask again when the saved answer is %s', async (answer) => {
    readResult = () => ({ data: { ...unanswered, pi_ai_summary_allowed: answer }, error: null });
    expect((await load()).open).toBe(false);
  });

  it.each([true, false])('closes with a quiet message when saving %s fails', async (allowed) => {
    saveResult = () => ({ data: null, error: { code: 'PGRST202', message: 'Could not find the function public.set_pi_ai_summary_allowed' } });
    let s = await load();
    await byId(s.modal, allowed ? 'pi-ai-prompt-allow' : 'pi-ai-prompt-dont-allow').props.onPress();
    await flush();
    s = screen();
    expect(s.open).toBe(false);
    expect(s.toast).not.toBeNull();
    expect(s.toast.props.notification.body).toBe(PI_AI_SAVE_FAILED_MESSAGE);
    expect(s.toast.props.notification.body).not.toContain('set_pi_ai_summary_allowed');
  });

  it('closes when saving throws', async () => {
    saveResult = () => Promise.reject(new Error('offline'));
    const s = await load();
    byId(s.modal, 'pi-ai-prompt-allow').props.onPress();
    await flush();
    const after = screen();
    expect(after.open).toBe(false);
    expect(after.toast).not.toBeNull();
  });

  const reopen = async () => {
    unmount('modal'); unmount('overlay');
    return load();
  };

  it.each(['close button', 'Android back', 'backdrop', 'Not now button'])('dismisses through %s as Not now and snoozes for 7 days without consent', async (method) => {
    const s = await load();
    if (method === 'close button') byId(s.modal, 'pi-ai-prompt-close').props.onPress();
    if (method === 'Not now button') byId(s.modal, 'pi-ai-prompt-not-now').props.onPress();
    if (method === 'Android back') s.modal.props.onRequestClose();
    if (method === 'backdrop') byId(s.modal, 'pi-ai-prompt-backdrop').props.onPress();
    const after = screen();
    expect(after.open).toBe(false);
    expect(after.toast).toBeNull();
    expect(saves()).toHaveLength(0);
    expect(unanswered.pi_ai_summary_allowed).toBeNull();
    expect(h.storage.get(piAiPromptSnoozeKey('u1'))).toBe(String(Date.parse(AFTER)));

    // Simulate an app restart: only persisted device storage remains.
    _resetPiAiPromptSnoozeSessionForTests();
    vi.setSystemTime(new Date(Date.parse(AFTER) + PI_AI_PROMPT_SNOOZE_MS - 1));
    expect((await reopen()).open).toBe(false);

    vi.setSystemTime(new Date(Date.parse(AFTER) + PI_AI_PROMPT_SNOOZE_MS));
    expect((await reopen()).open).toBe(true);
    expect(saves()).toHaveLength(0);
    expect(h.rpc).not.toHaveBeenCalledWith('set_pi_ai_summary_allowed', { p_allowed: true });
  });

  it('keeps one user dismissal separate from another user', async () => {
    const s = await load();
    s.modal.props.onRequestClose();
    await flush();
    expect((await reopen()).open).toBe(false);
    h.user = { id: 'u2', role: 'renter' };
    expect((await reopen()).open).toBe(true);
  });

  it('does not show the prompt if snooze storage cannot be read', async () => {
    h.storageReadFails = true;
    expect((await load()).open).toBe(false);
  });

  it('turns AI summary off if dismissed while an Allow save is pending', async () => {
    let finish: (v: any) => void = () => {};
    saveResult = () => {
      if (saves().length === 1) return new Promise((resolve) => { finish = resolve; });
      return { data: null, error: null };
    };
    const s = await load();
    byId(s.modal, 'pi-ai-prompt-allow').props.onPress();
    screen().modal.props.onRequestClose();
    expect(screen().open).toBe(false);
    finish({ data: null, error: null });
    await flush();
    expect(saves()).toEqual([
      ['set_pi_ai_summary_allowed', { p_allowed: true }],
      ['set_pi_ai_summary_allowed', { p_allowed: false }],
    ]);
  });

  it('can be closed while a save is pending', async () => {
    let finish: (v: any) => void = () => {};
    saveResult = () => new Promise((resolve) => { finish = resolve; });
    const s = await load();
    byId(s.modal, 'pi-ai-prompt-allow').props.onPress();
    const pending = screen();
    expect(pending.open).toBe(true);
    byId(pending.modal, 'pi-ai-prompt-backdrop').props.onPress();
    expect(screen().open).toBe(false);
    finish({ data: null, error: { message: 'failed' } });
    await flush();
    expect(screen().open).toBe(false);
  });

  it.each([true, false])('saves %s and closes on success', async (allowed) => {
    const s = await load();
    byId(s.modal, allowed ? 'pi-ai-prompt-allow' : 'pi-ai-prompt-dont-allow').props.onPress();
    await flush();
    expect(h.rpc).toHaveBeenCalledWith('set_pi_ai_summary_allowed', { p_allowed: allowed });
    const after = screen();
    expect(after.open).toBe(false);
    expect(after.toast).toBeNull();
  });

  it('does not carry an available overlay over to another user', async () => {
    expect((await load()).open).toBe(true);
    h.user = { id: 'u2', role: 'renter' };
    readResult = () => ({ data: null, error: { code: 'PGRST202' } });
    expect((await load()).overlay).toBeNull();
  });
});
