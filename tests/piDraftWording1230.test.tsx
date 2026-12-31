import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const h = vi.hoisted(() => ({
  cursor: 0, slots: [] as any[], effects: [] as Array<() => void>, cleanups: [] as Array<() => void>,
  draft: vi.fn(),
}));
vi.mock('react', async (importOriginal) => {
  const actual: any = await importOriginal();
  const slot = (init: () => any) => {
    const i = h.cursor++;
    if (!(i in h.slots)) h.slots[i] = init();
    return i;
  };
  const hooks = {
    useState: (init: any) => {
      const i = slot(() => typeof init === 'function' ? init() : init);
      return [h.slots[i], (v: any) => { h.slots[i] = typeof v === 'function' ? v(h.slots[i]) : v; }];
    },
    useRef: (init: any) => h.slots[slot(() => ({ current: init }))],
    useId: () => ':test:',
    useEffect: (fn: any) => {
      const i = h.cursor++;
      if (!(i in h.slots)) {
        h.slots[i] = true;
        h.effects.push(() => { const c = fn(); if (typeof c === 'function') h.cleanups.push(c); });
      }
    },
  };
  return { ...actual, ...hooks, default: { ...actual.default, ...hooks } };
});
vi.mock('react-native', () => ({
  Platform: { OS: 'web', select: (o: any) => o.web ?? o.default },
  View: 'View', Text: 'Text', Pressable: 'Pressable', ActivityIndicator: 'ActivityIndicator',
  StyleSheet: { create: (s: any) => s },
  AccessibilityInfo: { announceForAccessibility: vi.fn() },
}));
vi.mock('../services/piDraftWithPi', () => ({ draftWithPi: (...a: any[]) => h.draft(...a) }));
vi.mock('../components/ui/PiBadge', () => ({ PiBadge: 'PiBadge' }));
vi.mock('../contexts/ThemeContext', () => ({ useThemeContext: () => ({ theme: { textMuted: '#B8B8B8' }, isDark: false }) }));

import { DraftWithPiButton, fillIfComposerEmpty } from '../components/pi/DraftWithPiButton';
import { PI_DRAFT_COPY as C } from '../constants/piDraftCopy';

let value = '';
let insertions = 0;
const setValue = (v: React.SetStateAction<string>) => { value = typeof v === 'function' ? v(value) : v; };
function render(visible = true): any {
  let tree: any;
  for (let i = 0; i < 3; i++) {
    h.cursor = 0;
    tree = DraftWithPiButton({
      visible, kind: 'roommate', value,
      onPrefill: (text) => { insertions++; fillIfComposerEmpty(setValue, text); },
    });
  }
  h.effects.splice(0).forEach((e) => e());
  return tree;
}
function all(node: any): any[] {
  if (Array.isArray(node)) return node.flatMap(all);
  if (!node || typeof node !== 'object') return [];
  return [node, ...all(node.props?.children)];
}
const button = (tree: any) => all(tree).find((n) => n.props?.testID === 'draft-with-pi-button');
const live = (tree: any) => all(tree).find((n) => n.props?.accessibilityLiveRegion === 'polite');
const result = (source: 'ai' | 'fallback' = 'ai') => ({ text: source === 'ai' ? 'Hi! Is this still available?' : 'Hi! Basic message.', source, autoSend: false, note: null });
function deferred() {
  let resolve!: (v: any) => void;
  h.draft.mockImplementation(() => new Promise((r) => { resolve = r; }));
  return () => resolve(result());
}

beforeEach(() => {
  h.cursor = 0; h.slots = []; h.effects = []; h.cleanups = [];
  h.draft.mockReset(); h.draft.mockResolvedValue(result());
  value = ''; insertions = 0;
});
afterEach(() => { h.cleanups.forEach((c) => c()); });

describe('Write w/ Pi composer', () => {
  it('shows the button and explanation when the message box is empty', () => {
    const tree = render();
    expect(button(tree).props.accessibilityLabel).toBe('Write with Pi');
    expect(button(tree).props.accessibilityHint).toBe('Pi, our AI helper, puts a draft in the message box. Nothing is sent.');
    expect(all(button(tree)).some((n) => n.props?.children === 'Write w/ Pi')).toBe(true);
    expect(live(tree).type).toBe('Text');
    expect(live(tree).props.children).toBe('Pi, our AI helper, writes a first draft.\nYou edit it and send it.');
    expect(live(tree).props['aria-live']).toBe('polite');
  });

  it('hides the button and line when the person has typed text', () => {
    render();
    value = 'My own message';
    expect(render()).toBeNull();
    expect(h.draft).not.toHaveBeenCalled();
  });

  it('inserts an AI draft and keeps its note visible while editing', async () => {
    await button(render()).props.onPress();
    expect(value).toBe('Hi! Is this still available?');
    let tree = render();
    expect(button(tree)).toBeUndefined();
    expect(live(tree).props.children).toBe("Pi wrote this with AI. It hasn't been sent. Edit it, then send it when you're ready.");
    value += ' Thanks.';
    tree = render();
    expect(live(tree).props.children).toBe(C.aiAdded);
    expect(live(tree).props['aria-live']).toBe('polite');
    value = '';
    tree = render();
    expect(button(tree)).toBeDefined();
    expect(live(tree).props.children).toBe(C.helper);
  });

  it('shows the separate note for a backup draft that is not AI', async () => {
    h.draft.mockResolvedValue(result('fallback'));
    await button(render()).props.onPress();
    expect(value).toBe('Hi! Basic message.');
    expect(live(render()).props.children).toBe("Pi isn't available right now, so here's a basic message to start from. It hasn't been sent.");
  });

  it('shows Writing… and never overwrites text typed while Pi is working', async () => {
    const finish = deferred();
    const pending = button(render()).props.onPress();
    expect(all(render()).some((n) => n.props?.children === 'Writing…')).toBe(true);
    value = 'I started typing';
    expect(render()).toBeNull();
    finish();
    await pending;
    expect(value).toBe('I started typing');
    expect(insertions).toBe(0);
    expect(render()).toBeNull();
  });

  it('discards the result even if the person typed and then cleared the box', async () => {
    const finish = deferred();
    const pending = button(render()).props.onPress();
    value = 'x'; render();
    value = ''; render();
    finish(); await pending;
    expect(value).toBe('');
    expect(insertions).toBe(0);
    expect(live(render()).props.children).toBe(C.helper);
  });

  it('protects the latest composer value at insertion time', () => {
    let current = 'Typed just now';
    fillIfComposerEmpty((v: any) => { current = v(current); }, 'Pi text');
    expect(current).toBe('Typed just now');
    const read = (f: string) => fs.readFileSync(path.resolve(__dirname, '..', f), 'utf8');
    const usages: Array<[string, string]> = [
      ['screens/shared/ChatScreen.tsx', 'inputText'],
      ['screens/web/WebChatScreen.tsx', 'draft'],
      ['components/wholeApartment/ApartmentInquirySheet.tsx', 'note'],
    ];
    for (const [f, v] of usages) {
      const src = read(f);
      const start = src.indexOf('<DraftWithPiButton');
      const usage = src.slice(start, src.indexOf('/>', start));
      expect(usage, f).toContain('value={' + v + '}');
      expect(usage, f).toContain('fillIfComposerEmpty');
    }
  });
});
