// @vitest-environment node
/**
 * Regression test for the mobile-web glass tab bar clearance loop (found in review of 96b5132d).
 *
 * useGlassContentClearance watches document.body for changes. On 96b5132d every pass of its apply()
 * measured the safe area by adding and removing a probe <div> on <body>, which the watcher saw as a
 * change, so it scheduled another pass on the next frame, forever, while the bar was showing.
 *
 * This runs the real hook (React's real useEffect/useRef) against a small fake DOM that implements the
 * parts the hook uses, including MutationObserver delivery as microtasks and requestAnimationFrame.
 * A "scan" is one full-page pass: apply() calls document.body.querySelectorAll('div') exactly once.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// React's real hook implementations, driven directly (no DOM renderer needed).
const rh = vi.hoisted(() => ({ refs: [] as any[], effects: [] as Array<() => any> }));
vi.mock('react', async (importOriginal) => {
  const actual: any = await importOriginal();
  return {
    ...actual,
    useRef: (init: any) => { const r = { current: init }; rh.refs.push(r); return r; },
    useEffect: (fn: () => any) => { rh.effects.push(fn); },
  };
});

vi.mock('../../contexts/ThemeContext', () => ({
  useThemeContext: () => ({ themePreference: 'light', systemColorScheme: 'light' }),
}));

type Listener = (records: unknown[]) => void;

class FakeStyle {
  props = new Map<string, { value: string; priority: string }>();
  constructor(private el: FakeEl, private notify: (el: FakeEl, attr: string) => void) {}
  setProperty(name: string, value: string, priority = '') {
    this.props.set(name, { value, priority });
    this.notify(this.el, 'style');
  }
  removeProperty(name: string) {
    const had = this.props.delete(name);
    if (had) this.notify(this.el, 'style');
  }
  getPropertyValue(name: string) { return this.props.get(name)?.value ?? ''; }
  getPropertyPriority(name: string) { return this.props.get(name)?.priority ?? ''; }
  set cssText(v: string) {
    for (const part of v.split(';')) {
      const i = part.indexOf(':');
      if (i > 0) this.props.set(part.slice(0, i).trim(), { value: part.slice(i + 1).trim(), priority: '' });
    }
    this.notify(this.el, 'style');
  }
  get paddingBottom() { return this.getPropertyValue('padding-bottom'); }
  set paddingBottom(v: string) { this.setProperty('padding-bottom', v); }
}

class FakeEl {
  children: FakeEl[] = [];
  parent: FakeEl | null = null;
  attrs = new Map<string, string>();
  style: FakeStyle;
  textContent = '';
  id = '';
  scrollWidth = 0; clientWidth = 0; scrollHeight = 0; clientHeight = 0;
  rect = { top: 0, bottom: 0, height: 0, width: 0 };
  computed: Record<string, string> = {};
  tagName: string;
  constructor(tag: string, private doc: FakeDoc) {
    this.tagName = tag.toUpperCase();
    this.style = new FakeStyle(this, (el, a) => doc.mutated(el, 'attributes', a));
  }
  get firstElementChild() { return this.children[0] ?? null; }
  get isConnected(): boolean {
    let n: FakeEl | null = this;
    while (n) { if (n === this.doc.documentElement) return true; n = n.parent; }
    return false;
  }
  appendChild(c: FakeEl) {
    if (c.parent) c.parent.children = c.parent.children.filter((x) => x !== c);
    c.parent = this;
    this.children.push(c);
    this.doc.mutated(this, 'childList');
    return c;
  }
  remove() {
    if (!this.parent) return;
    const p = this.parent;
    p.children = p.children.filter((x) => x !== this);
    this.parent = null;
    this.doc.mutated(p, 'childList');
  }
  setAttribute(k: string, v: string) { this.attrs.set(k, String(v)); this.doc.mutated(this, 'attributes', k); }
  getAttribute(k: string) { return this.attrs.has(k) ? this.attrs.get(k)! : null; }
  hasAttribute(k: string) { return this.attrs.has(k); }
  removeAttribute(k: string) { if (this.attrs.delete(k)) this.doc.mutated(this, 'attributes', k); }
  getBoundingClientRect() {
    if (this.style.props.has('height') && /env\(safe-area-inset-bottom/.test(this.style.getPropertyValue('height'))) {
      return { ...this.rect, height: this.doc.safeArea };
    }
    return this.rect;
  }
  descendants(): FakeEl[] {
    const out: FakeEl[] = [];
    const walk = (n: FakeEl) => { for (const c of n.children) { out.push(c); walk(c); } };
    walk(this);
    return out;
  }
  querySelectorAll(sel: string) {
    if (this === this.doc.body && sel === 'div') this.doc.scans++;
    return this.descendants().filter((e) => e.tagName === sel.toUpperCase());
  }
  contains(n: FakeEl) { return n === this || this.descendants().includes(n); }
}

type Obs = { cb: Listener; target: FakeEl | null; opts: any; queue: unknown[] };

class FakeDoc {
  documentElement: FakeEl;
  body: FakeEl;
  head: FakeEl;
  scans = 0;
  safeArea = 0;
  observers: Obs[] = [];
  pendingNotify = false;
  constructor() {
    this.documentElement = new FakeEl('html', this);
    this.head = new FakeEl('head', this);
    this.body = new FakeEl('body', this);
    this.documentElement.appendChild(this.head);
    this.documentElement.appendChild(this.body);
  }
  createElement(tag: string) { return new FakeEl(tag, this); }
  getElementById(id: string): FakeEl | null {
    return this.documentElement.descendants().find((e) => e.id === id) ?? null;
  }
  mutated(el: FakeEl, type: 'childList' | 'attributes', attr?: string) {
    for (const o of this.observers) {
      if (!o.target) continue;
      const inScope = o.opts?.subtree ? o.target.contains(el) : o.target === el;
      if (!inScope) continue;
      if (type === 'childList' && !o.opts?.childList) continue;
      if (type === 'attributes') {
        if (!o.opts?.attributes) continue;
        if (o.opts.attributeFilter && !o.opts.attributeFilter.includes(attr)) continue;
      }
      o.queue.push({ type, target: el });
    }
    if (!this.pendingNotify) {
      this.pendingNotify = true;
      queueMicrotask(() => {
        this.pendingNotify = false;
        for (const o of this.observers) {
          if (o.queue.length) { const r = o.queue; o.queue = []; o.cb(r); }
        }
      });
    }
  }
}

let doc: FakeDoc;
let frames: Array<() => void>;
let cleanups: Array<() => void>;
let winListeners: Record<string, Array<() => void>>;

async function mountHook(active = true) {
  const { useGlassContentClearance } = await import('../components/navigation/glassTabBarWeb');
  rh.refs.length = 0;
  rh.effects.length = 0;
  useGlassContentClearance(active);
  const eff = rh.effects.slice();
  const cs: Array<() => void> = [];
  for (const fn of eff) { const c = fn(); if (typeof c === 'function') cs.push(c); }
  const setActive = async (on: boolean) => {
    for (const c of cs) c();
    cs.length = 0;
    rh.effects.length = 0;
    useGlassContentClearance(on);
    for (const fn of rh.effects) { const c = fn(); if (typeof c === 'function') cs.push(c); }
  };
  cleanups.push(() => { for (const c of cs) c(); });
  return { setActive };
}

/** Run animation frames and microtasks until idle or the frame budget is used up. */
async function runFrames(max: number) {
  for (let i = 0; i < max; i++) {
    await Promise.resolve(); await Promise.resolve();
    if (!frames.length) return i;
    const f = frames; frames = [];
    for (const cb of f) cb();
  }
  await Promise.resolve(); await Promise.resolve();
  return max;
}

function addScroller(paddingBottom = '') {
  const scroller = doc.createElement('div');
  scroller.computed = { overflowY: 'auto' };
  scroller.rect = { top: 0, bottom: 844, height: 844, width: 390 };
  scroller.clientWidth = 390; scroller.scrollWidth = 390; scroller.clientHeight = 844; scroller.scrollHeight = 3000;
  const content = doc.createElement('div');
  content.computed = { paddingBottom: paddingBottom || '0px' };
  if (paddingBottom) content.style.props.set('padding-bottom', { value: paddingBottom, priority: '' });
  scroller.appendChild(content);
  doc.body.appendChild(scroller);
  return { scroller, content };
}

beforeEach(() => {
  doc = new FakeDoc();
  frames = [];
  cleanups = [];
  winListeners = {};
  const g = globalThis as any;
  g.document = doc;
  g.window = {
    innerHeight: 844,
    innerWidth: 390,
    addEventListener: (t: string, f: () => void) => { (winListeners[t] ||= []).push(f); },
    removeEventListener: (t: string, f: () => void) => { winListeners[t] = (winListeners[t] || []).filter((x) => x !== f); },
    visualViewport: null,
  };
  g.getComputedStyle = (el: FakeEl) => ({
    overflowY: el.computed.overflowY ?? 'visible',
    paddingBottom: el.style.getPropertyValue('padding-bottom') || el.computed.paddingBottom || '0px',
  });
  g.requestAnimationFrame = (cb: () => void) => { frames.push(cb); return frames.length; };
  g.cancelAnimationFrame = () => { frames = []; };
  g.MutationObserver = class {
    o: Obs;
    constructor(cb: Listener) { this.o = { cb, target: null, opts: null, queue: [] }; doc.observers.push(this.o); }
    observe(target: FakeEl, opts: any) { this.o.target = target; this.o.opts = opts; }
    disconnect() { this.o.target = null; this.o.queue = []; }
    takeRecords() { const r = this.o.queue; this.o.queue = []; return r; }
  };
  (g as any).IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(() => {
  for (const c of cleanups) { try { c(); } catch {} }
  const g = globalThis as any;
  delete g.document; delete g.window; delete g.getComputedStyle;
  delete g.requestAnimationFrame; delete g.cancelAnimationFrame; delete g.MutationObserver;
});

describe('glass tab bar clearance does not loop while idle', () => {
  it('stops scanning after the page settles (no endless per-frame full-page scans)', async () => {
    const { content } = addScroller();
    await mountHook(true);
    await runFrames(10); // settle
    const before = doc.scans;
    await runFrames(180); // ~3 seconds of frames with nothing changing on the page
    const idleScans = doc.scans - before;
    expect(content.style.getPropertyValue('padding-bottom')).toBe('98px');
    expect(idleScans).toBe(0);
  });

  it('settles again after content is added, and its own padding writes do not restart it', async () => {
    addScroller();
    await mountHook(true);
    await runFrames(10);
    const extra = addScroller('120px'); // already has enough padding of its own
    await runFrames(10);
    const before = doc.scans;
    await runFrames(180);
    expect(doc.scans - before).toBe(0);
    expect(extra.content.style.getPropertyValue('padding-bottom')).toBe('120px');
    expect(extra.content.hasAttribute('data-rhome-glass-pad')).toBe(false);
  });

  it('measures the safe area again on resize and keeps the clearance in step', async () => {
    const { content } = addScroller();
    await mountHook(true);
    await runFrames(10);
    expect(content.style.getPropertyValue('padding-bottom')).toBe('98px');
    doc.safeArea = 34;
    for (const f of winListeners.resize || []) f();
    await runFrames(10);
    expect(content.style.getPropertyValue('padding-bottom')).toBe('120px');
    const before = doc.scans;
    await runFrames(180);
    expect(doc.scans - before).toBe(0);
  });

  it('restores padding and stops observing when the bar is hidden', async () => {
    const { content } = addScroller();
    const m = await mountHook(true);
    await runFrames(10);
    expect(content.hasAttribute('data-rhome-glass-pad')).toBe(true);
    await m.setActive(false);
    expect(content.style.getPropertyValue('padding-bottom')).toBe('');
    expect(content.hasAttribute('data-rhome-glass-pad')).toBe(false);
    const before = doc.scans;
    addScroller();
    await runFrames(60);
    expect(doc.scans - before).toBe(0);
  });
});
