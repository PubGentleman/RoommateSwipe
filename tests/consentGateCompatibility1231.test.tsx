import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import React from 'react';

vi.mock('../components/WebBrandLogo', () => ({ WebBrandLogo: 'WebBrandLogo' }));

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
    accept: vi.fn(),
    write: vi.fn(),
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
  Platform: { get OS() { return h.platform; }, select: (o: any) => o[h.platform] ?? (h.platform !== 'web' ? o.native : undefined) ?? o.default },
  View: 'View', Text: 'Text', Pressable: 'Pressable', ScrollView: 'ScrollView', ActivityIndicator: 'ActivityIndicator',
  StyleSheet: { create: (s: any) => s, absoluteFill: { position: 'absolute' } },
  useWindowDimensions: () => ({ width: 390, height: 844 }),
}));
vi.mock('@expo/vector-icons', () => ({ Feather: 'Feather' }));
vi.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: vi.fn() }) }));
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
vi.mock('../components/RhomeLogo', () => ({ RhomeLogo: 'RhomeLogo' }));
vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ user: h.user, acceptTerms: (...args: any[]) => h.accept(...args), logout: vi.fn() }),
}));
vi.mock('../lib/supabase', () => ({
  supabase: {
    rpc: (...args: any[]) => h.rpc(...args),
    from: (table: string) => ({
      update: (patch: any) => ({
        eq: (column: string, id: string) => ({
          select: () => h.write(table, patch, column, id),
        }),
      }),
    }),
  },
}));

import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import ConsentGateScreen from '../screens/auth/ConsentGateScreen';
import { recordTermsAcceptance } from '../services/termsAcceptanceService';
import { applySocialHostSignup } from '../services/socialHostSignupService';
import { CONSENT_COPY, LEGACY_CONSENT_PI_LABEL, TERMS_VERSION, needsTermsConsent } from '../utils/legalConsent';
import { PI_PROFILE_LEGAL_STRINGS } from '../constants/piProfileStrings';

const BEFORE = '2027-01-13T04:59:59Z';
const AFTER = '2027-01-13T05:00:00Z';
const AT = '2026-12-31T11:00:00Z';
const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), 'utf8');

let probe: any;
let threeParamError: any;
let writeError: any;
let newBackend: boolean;
let stored: any;

function actualAcceptTerms() {
  const text = read('contexts/AuthContext.tsx');
  const sf = ts.createSourceFile('AuthContext.tsx', text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let init: ts.Expression | undefined;
  const visit = (n: ts.Node) => {
    if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.name.text === 'acceptTerms') init = n.initializer;
    ts.forEachChild(n, visit);
  };
  visit(sf);
  if (!init) throw new Error('acceptTerms not found');
  const source = init.getText(sf).replace("await import('../services/termsAcceptanceService')", 'await loadService()');
  const js = ts.transpileModule('const fn = ' + source + ';', {
    compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.ESNext },
  }).outputText;
  const setUser = (fn: any) => { h.user = fn(h.user); };
  const StorageService = {
    getCurrentUser: async () => stored,
    setCurrentUser: async (u: any) => { stored = u; },
  };
  return new Function('user', 'loadService', 'setUser', 'StorageService', js + '\nreturn fn;')(
    h.user, async () => ({ recordTermsAcceptance }), setUser, StorageService,
  );
}

function render(node: any, id = 'root'): any {
  if (Array.isArray(node)) return node.map((n, i) => render(n, id + '.' + i));
  if (!node || typeof node !== 'object') return node;
  if (typeof node.type === 'function') {
    const key = id + ':' + node.type.name;
    h.select(key);
    h.get().cursor = 0;
    const out = node.type(node.props);
    return render(out, key);
  }
  return { ...node, props: { ...node.props, children: render(node.props?.children, id + '.c') } };
}
function screen(): any {
  const tree = render(React.createElement(ConsentGateScreen));
  h.effects.splice(0).forEach((e) => e());
  return tree;
}
async function settle(): Promise<any> {
  for (let i = 0; i < 8; i++) await Promise.resolve();
  await new Promise((r) => setTimeout(r, 0));
  return screen();
}
async function mount(): Promise<any> { screen(); return settle(); }
function find(node: any, pred: (n: any) => boolean): any[] {
  if (Array.isArray(node)) return node.flatMap((n) => find(n, pred));
  if (!node || typeof node !== 'object') return [];
  return [...(pred(node) ? [node] : []), ...find(node.props?.children, pred)];
}
const byId = (tree: any, id: string) => find(tree, (n) => n.props?.testID === id)[0];
function text(node: any): string {
  if (Array.isArray(node)) return node.map(text).join(' ');
  if (node == null || typeof node === 'boolean') return '';
  if (typeof node !== 'object') return String(node);
  return text(node.props?.children);
}
async function click(id: string) {
  const el = byId(screen(), id);
  if (!el) throw new Error('Missing control ' + id);
  await el.props.onPress();
  return screen();
}
const termsCalls = () => h.rpc.mock.calls.filter((c: any[]) => c[0] === 'record_terms_acceptance');

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(BEFORE));
  h.states.clear();
  h.effects.length = 0;
  h.platform = 'ios';
  h.user = { id: 'u1', role: 'renter', termsAcceptedAt: null, termsVersion: null, piAiSummaryAllowed: null };
  stored = { ...h.user };
  newBackend = false;
  threeParamError = null;
  writeError = null;
  probe = { data: null, error: { code: 'PGRST202', message: 'Could not find the function' } };
  h.rpc.mockReset();
  h.write.mockReset();
  h.rpc.mockImplementation(async (name: string, args: any) => {
    if (name === 'get_my_pi_profile_settings') return probe;
    if (name !== 'record_terms_acceptance') return { data: null, error: null };
    if (writeError) return { data: null, error: writeError };
    if ('p_pi_ai_summary_allowed' in args) {
      if (threeParamError) return { data: null, error: threeParamError };
      if (!newBackend) return { data: null, error: { code: 'PGRST202', message: 'Could not find the function' } };
    }
    return { data: AT, error: null };
  });
  h.write.mockResolvedValue({ data: [{ id: 'u1' }], error: null });
  h.accept.mockReset();
  h.accept.mockImplementation((...args: any[]) => actualAcceptTerms()(...args));
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

function enableBackend() {
  newBackend = true;
  probe = { data: { collection_active: true, pi_ai_summary_allowed: null }, error: null };
  vi.setSystemTime(new Date(AFTER));
}

describe.each(['ios', 'android', 'web'])('Consent Gate on %s', (platform) => {
  it('lets a user who must accept Terms finish using only the production two-parameter signature before launch', async () => {
    h.platform = platform;
    const tree = await mount();
    expect(needsTermsConsent(h.user)).toBe(true);
    expect(h.rpc).not.toHaveBeenCalled();
    expect(text(tree)).toContain(LEGACY_CONSENT_PI_LABEL);
    expect(find(tree, (n) => n.props?.accessibilityRole === 'radio')).toHaveLength(0);
    expect(text(tree)).not.toContain(PI_PROFILE_LEGAL_STRINGS.prompt_title);

    await click('consent-continue');
    expect(termsCalls()).toHaveLength(0);
    expect(text(screen())).toContain(CONSENT_COPY.mustAgree);
    expect(needsTermsConsent(h.user)).toBe(true);

    await click('consent-terms');
    expect(termsCalls()).toHaveLength(0);
    await click('consent-continue');
    expect(h.rpc.mock.calls).toEqual([
      ['record_terms_acceptance', { p_version: TERMS_VERSION, p_pi_chat_learning: false }],
    ]);
    expect(needsTermsConsent(h.user)).toBe(false);
    expect(h.user.piAiSummaryAllowed).toBeNull();
    expect(stored.termsAcceptedAt).toBe(AT);
  });
});

describe('Consent Gate availability and errors', () => {
  it('preserves the released optional chat-learning checkbox without granting AI-summary consent', async () => {
    await mount();
    await click('consent-terms');
    await click('consent-pi-learning');
    await click('consent-continue');
    expect(termsCalls()).toEqual([
      ['record_terms_acceptance', { p_version: TERMS_VERSION, p_pi_chat_learning: true }],
    ]);
    expect(h.user.piAiSummaryAllowed).toBeNull();
  });

  it.each([
    { data: null, error: { code: 'PGRST202' } },
    { data: null, error: { code: '500', message: 'network' } },
    { data: null, error: null },
    { data: { collection_active: false, pi_ai_summary_allowed: null }, error: null },
  ])('shows and uses the released consent screen after launch if the backend is unavailable: %j', async (response) => {
    vi.setSystemTime(new Date(AFTER));
    probe = response;
    const tree = await mount();
    expect(byId(tree, 'consent-pi-learning')).toBeTruthy();
    expect(find(tree, (n) => n.props?.accessibilityRole === 'radio')).toHaveLength(0);
    await click('consent-terms');
    await click('consent-continue');
    expect(termsCalls()).toEqual([
      ['record_terms_acceptance', { p_version: TERMS_VERSION, p_pi_chat_learning: false }],
    ]);
    expect(needsTermsConsent(h.user)).toBe(false);
  });

  it('shows the released screen when the availability check throws', async () => {
    vi.setSystemTime(new Date(AFTER));
    h.rpc.mockRejectedValueOnce(new Error('offline'));
    const tree = await mount();
    expect(byId(tree, 'consent-pi-learning')).toBeTruthy();
    expect(termsCalls()).toHaveLength(0);
  });

  it.each([true, false])('uses the new consent choice after launch when available (allow=%s)', async (allow) => {
    enableBackend();
    const tree = await mount();
    expect(byId(tree, 'consent-pi-learning')).toBeUndefined();
    await click('consent-terms-checkbox');
    await click('consent-continue-btn');
    expect(termsCalls()).toHaveLength(0);
    const radios = find(screen(), (n) => n.props?.accessibilityRole === 'radio');
    expect(radios).toHaveLength(2);
    radios[allow ? 0 : 1].props.onPress();
    await click('consent-continue-btn');
    expect(termsCalls()).toEqual([
      ['record_terms_acceptance', { p_version: TERMS_VERSION, p_pi_chat_learning: allow, p_pi_ai_summary_allowed: allow }],
    ]);
    expect(h.user.piAiSummaryAllowed).toBe(allow);
  });

  it.each(['PGRST202', '42883'])('falls back once to two parameters on %s without recording AI consent', async (code) => {
    enableBackend();
    threeParamError = { code, message: 'function missing' };
    const result = await recordTermsAcceptance(TERMS_VERSION, true, true);
    expect(termsCalls()).toEqual([
      ['record_terms_acceptance', { p_version: TERMS_VERSION, p_pi_chat_learning: true, p_pi_ai_summary_allowed: true }],
      ['record_terms_acceptance', { p_version: TERMS_VERSION, p_pi_chat_learning: false }],
    ]);
    expect(result.recordedAiSummary).toBe(false);
    expect(result.aiSummaryAllowed).toBeNull();
  });

  it('never calls three parameters before launch, even if an AI choice is passed', async () => {
    await actualAcceptTerms()(TERMS_VERSION, true, true);
    expect(h.rpc.mock.calls).toEqual([
      ['record_terms_acceptance', { p_version: TERMS_VERSION, p_pi_chat_learning: false }],
    ]);
    expect(h.user.piAiSummaryAllowed).toBeNull();
  });

  it.each(['42501', '22023', 'PGRST301', '500'])('does not fall back or grant access on %s after launch', async (code) => {
    enableBackend();
    threeParamError = { code, message: 'Save failed' };
    await expect(actualAcceptTerms()(TERMS_VERSION, false, false)).rejects.toThrow('Save failed');
    expect(termsCalls()).toHaveLength(1);
    expect(needsTermsConsent(h.user)).toBe(true);
    expect(stored.termsAcceptedAt).toBeNull();
  });

  it('keeps the Terms gate open after a save error and allows the user to retry', async () => {
    writeError = { code: '42501', message: 'Save failed' };
    await mount();
    await click('consent-terms');
    await click('consent-continue');
    expect(text(screen())).toContain('Save failed');
    expect(needsTermsConsent(h.user)).toBe(true);
    expect(termsCalls()).toHaveLength(1);
    writeError = null;
    await click('consent-continue');
    expect(termsCalls()).toHaveLength(2);
    expect(needsTermsConsent(h.user)).toBe(false);
  });

  it('propagates errors from fallback and thrown network failures', async () => {
    enableBackend();
    const original = h.rpc.getMockImplementation()!;
    h.rpc.mockImplementation(async (name: string, args: any) => {
      if (name === 'record_terms_acceptance') {
        return 'p_pi_ai_summary_allowed' in args
          ? { data: null, error: { code: 'PGRST202' } }
          : { data: null, error: { code: '42501', message: 'Fallback failed' } };
      }
      return original(name, args);
    });
    await expect(actualAcceptTerms()(TERMS_VERSION, true, true)).rejects.toThrow('Fallback failed');
    expect(needsTermsConsent(h.user)).toBe(true);

    h.rpc.mockImplementation(async (name: string, args: any) => {
      if (name === 'record_terms_acceptance') throw new Error('offline');
      return original(name, args);
    });
    h.rpc.mockClear();
    await expect(actualAcceptTerms()(TERMS_VERSION, true, true)).rejects.toThrow('offline');
    expect(termsCalls()).toHaveLength(1);
    expect(needsTermsConsent(h.user)).toBe(true);
  });

  it('uses the same Consent Gate for native and web through RootNavigator', () => {
    expect(read('navigation/RootNavigator.tsx')).toContain("import ConsentGateScreen from '../screens/auth/ConsentGateScreen'");
  });
});

describe('Social sign-up host setup', () => {
  const hostCalls = () => h.rpc.mock.calls.filter((c: any[]) => c[0] === 'set_my_host_setup');

  it('sets the host role and a valid onboarding step after success', async () => {
    const user = { role: 'renter', onboarding_step: 'profile' };
    await applySocialHostSignup('u1', user);
    expect(user).toEqual({ role: 'host', onboarding_step: 'plan' });
    expect(h.write).toHaveBeenCalledExactlyOnceWith('users', { onboarding_step: 'plan' }, 'id', 'u1');
  });

  it.each(['error', 'throw'])('leaves the user as a renter and does not retry when host setup fails (%s)', async (mode) => {
    h.rpc.mockImplementation(async () => {
      if (mode === 'throw') throw new Error('offline');
      return { data: null, error: { code: '42501', message: 'permission denied' } };
    });
    const user = { role: 'renter', onboarding_step: 'profile' };
    await applySocialHostSignup('u1', user);
    expect(user).toEqual({ role: 'renter', onboarding_step: 'profile' });
    expect(hostCalls()).toHaveLength(1);
    expect(h.write).not.toHaveBeenCalled();
    expect(console.warn).toHaveBeenCalledTimes(1);
  });

  it.each([
    { data: null, error: { code: '42501', message: 'permission denied' } },
    { data: null, error: { code: '23514', message: 'users_onboarding_step_check' } },
    { data: [], error: null },
    { data: null, error: null },
  ])('does not change the local onboarding step when its update is blocked: %j', async (response) => {
    h.write.mockResolvedValue(response);
    const user = { role: 'renter', onboarding_step: 'profile' };
    await applySocialHostSignup('u1', user);
    expect(user).toEqual({ role: 'host', onboarding_step: 'profile' });
    expect(hostCalls()).toHaveLength(1);
    expect(h.write).toHaveBeenCalledTimes(1);
    expect(console.warn).toHaveBeenCalledTimes(1);
  });

  it('handles a thrown onboarding update error once', async () => {
    h.write.mockRejectedValue(new Error('offline'));
    const user = { role: 'renter', onboarding_step: 'profile' };
    await expect(applySocialHostSignup('u1', user)).resolves.toBeUndefined();
    expect(user.onboarding_step).toBe('profile');
    expect(h.write).toHaveBeenCalledTimes(1);
  });

  it('is wired into AuthContext', () => {
    const auth = read('contexts/AuthContext.tsx');
    expect(auth).toContain('await applySocialHostSignup(session.user.id, userData)');
    expect(auth).toContain('await recordTermsAcceptance(version, piChatLearning, piAiSummaryAllowed)');
  });
});
