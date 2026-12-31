import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, ScrollView, View, useWindowDimensions, type ScrollViewProps, type ViewProps, type LayoutChangeEvent } from 'react-native';
import { DeckCompactContext } from "./DeckCompactContext";
import * as SafeArea from 'react-native-safe-area-context';

type Role = 'host' | 'renter';
type Metrics = { barHeight: number; bottomInset: number; top: number; bottomPadding: number };
type Rect = { top: number; bottom: number; height: number; width: number };

const listeners = new Set<() => void>();
const nativeBars: Partial<Record<Role, { total: number; inset: number }>> = {};
let webMetrics: Metrics | null = null;
let safeCache: { key: string; value: number } | null = null;
let stopWeb: (() => void) | null = null;

function emit() { listeners.forEach((l) => l()); }

function same(a: Metrics | null, b: Metrics | null) {
  if (!a || !b) return a === b;
  return a.barHeight === b.barHeight && a.bottomInset === b.bottomInset && a.top === b.top && a.bottomPadding === b.bottomPadding;
}

function readWebSafeArea(): number {
  const key = window.innerWidth + 'x' + window.innerHeight;
  if (safeCache?.key === key) return safeCache.value;
  const probe = document.createElement('div');
  probe.setAttribute('data-deck-safe-probe', 'true');
  probe.style.cssText = 'position:fixed;left:0;bottom:0;width:0;height:env(safe-area-inset-bottom, 0px);visibility:hidden;pointer-events:none;';
  document.body.appendChild(probe);
  const value = probe.getBoundingClientRect().height;
  probe.remove();
  safeCache = { key, value };
  return value;
}

function measureWebBar(): Metrics {
  const safe = readWebSafeArea();
  const bars = Array.from(document.querySelectorAll<HTMLElement>('[data-rgt~="bar"]'));
  for (const bar of bars) {
    const r = bar.getBoundingClientRect();
    const cs = getComputedStyle(bar);
    if (r.height <= 0 || r.width <= 0 || cs.display === 'none' || cs.visibility === 'hidden') continue;
    const bottomInset = Math.max(safe, window.innerHeight - r.bottom, 0);
    const top = Math.min(r.top, window.innerHeight - bottomInset - r.height);
    return { barHeight: r.height, bottomInset, top, bottomPadding: Math.ceil(r.height + bottomInset + 16) };
  }
  return { barHeight: 0, bottomInset: safe, top: window.innerHeight - safe, bottomPadding: Math.ceil(safe + 16) };
}

function startWeb() {
  let raf = 0;
  const update = () => {
    raf = 0;
    const next = measureWebBar();
    if (!same(webMetrics, next)) { webMetrics = next; emit(); }
  };
  const schedule = () => { if (!raf) raf = requestAnimationFrame(update); };
  const resize = () => { safeCache = null; schedule(); };
  webMetrics = measureWebBar();
  const mo = new MutationObserver((records) => {
    const relevant = records.some((r) => {
      if (r.type === 'attributes') return true;
      return [...Array.from(r.addedNodes), ...Array.from(r.removedNodes)].some((n) => !(n instanceof HTMLElement && n.hasAttribute('data-deck-safe-probe')));
    });
    if (relevant) schedule();
  });
  mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class', 'data-rgt'] });
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', resize);
  window.visualViewport?.addEventListener('resize', resize);
  document.addEventListener('transitionend', schedule);
  stopWeb = () => {
    mo.disconnect();
    if (raf) cancelAnimationFrame(raf);
    window.removeEventListener('resize', resize);
    window.removeEventListener('orientationchange', resize);
    window.visualViewport?.removeEventListener('resize', resize);
    document.removeEventListener('transitionend', schedule);
    stopWeb = null;
  };
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (Platform.OS === 'web' && typeof document !== 'undefined' && document.body && !stopWeb) startWeb();
  return () => {
    listeners.delete(listener);
    if (!listeners.size && stopWeb) stopWeb();
  };
}

/** Records the actual native tab bar, whose outer layout includes the bottom safe-area padding. */
export function useNativeDeckTabBar(role: Role, bottomInset: number) {
  return useCallback((e: LayoutChangeEvent) => {
    if (Platform.OS === 'web') return;
    const total = e.nativeEvent.layout.height;
    const prev = nativeBars[role];
    if (total > 0 && (!prev || prev.total !== total || prev.inset !== bottomInset)) {
      nativeBars[role] = { total, inset: bottomInset };
      emit();
    }
  }, [role, bottomInset]);
}

export function useDeckTabMetrics(role: Role): Metrics {
  const { height } = useWindowDimensions();
  let safeContext: any = EmptyInsets;
  try { safeContext = (SafeArea as any).SafeAreaInsetsContext || EmptyInsets; } catch { /* Partial test mocks may omit the context. */ }
  const insets = useContext<any>(safeContext || EmptyInsets);
  const get = () => {
    if (Platform.OS === 'web') {
      if (!webMetrics && typeof document !== 'undefined' && document.body) webMetrics = measureWebBar();
      return webMetrics;
    }
    return nativeBars[role] || null;
  };
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const off = subscribe(() => setVersion((v) => v + 1));
    setVersion((v) => v + 1);
    return off;
  }, []);
  void version;
  if (Platform.OS === 'web') {
    return get() as Metrics || { barHeight: 0, bottomInset: 0, top: height, bottomPadding: 16 };
  }
  const measured = get() as { total: number; inset: number } | null;
  const bottomInset = insets?.bottom ?? measured?.inset ?? 0;
  const barHeight = measured ? Math.max(0, measured.total - measured.inset) : (Platform.OS === 'ios' ? 64 : 60);
  return { barHeight, bottomInset, top: height - barHeight - bottomInset, bottomPadding: Math.ceil(barHeight + bottomInset + 16) };
}

const EmptyInsets = createContext<any>(null);

const ScrollContext = createContext<{ current: number } | null>(null);

export function DeckScrollView({ deckRole = 'renter', fitEnabled = true, contentContainerStyle, onScroll, ...props }: ScrollViewProps & { deckRole?: Role; fitEnabled?: boolean }) {
  const { width } = useWindowDimensions();
  const metrics = useDeckTabMetrics(deckRole);
  const offset = useRef(0);
  const enabled = fitEnabled && !(Platform.OS === 'web' && width >= 1024);
  return (
    <ScrollContext.Provider value={offset}>
      <ScrollView
        {...props}
        scrollEventThrottle={props.scrollEventThrottle ?? 16}
        onScroll={(e) => { offset.current = e.nativeEvent.contentOffset.y; onScroll?.(e); }}
        contentContainerStyle={enabled ? [contentContainerStyle, { paddingBottom: metrics.bottomPadding }] : contentContainerStyle}
      />
    </ScrollContext.Provider>
  );
}

type Part = 'photo' | 'actions' | 'helper';
export function deckMinimumPhotoHeight(viewportHeight: number, photoWidth: number): number {
  if (viewportHeight >= 800) return Math.ceil(photoWidth - 0.01);
  if (viewportHeight >= 667) return Math.ceil(photoWidth * 3 / 4 - 0.01);
  return 200;
}

type FitContext = {
  desktop?: boolean;
  cardMaxHeight?: number;
  photoHeight: number | undefined;
  compact: number;
  viewportHeight: number;
  register: (part: Part, node: any) => void;
  schedule: () => void;
};
const DeckFitContext = createContext<FitContext | null>(null);

function measure(node: any): Promise<Rect | null> {
  return new Promise((resolve) => {
    if (!node) { resolve(null); return; }
    if (Platform.OS === 'web' && typeof node.getBoundingClientRect === 'function') {
      const r = node.getBoundingClientRect();
      resolve({ top: r.top, bottom: r.bottom, height: r.height, width: r.width });
    } else if (typeof node.measureInWindow === 'function') {
      node.measureInWindow((_x: number, y: number, width: number, height: number) => resolve({ top: y, bottom: y + height, height, width }));
    } else resolve(null);
  });
}

function webScroll(node: HTMLElement): number {
  let total = window.scrollY || 0;
  for (let p = node.parentElement; p; p = p.parentElement) total += p.scrollTop || 0;
  return total;
}

/** Ignore measurements taken while the card is being swiped; rotation changes its bounds. */
function webSwiping(node: HTMLElement): boolean {
  for (let p: HTMLElement | null = node; p; p = p.parentElement) {
    const t = getComputedStyle(p).transform;
    if (!t || t === 'none') continue;
    const m = /^matrix\(([^)]+)\)$/.exec(t);
    if (!m) return true;
    const v = m[1].split(',').map(Number);
    if (Math.abs(v[0] - 1) > 0.001 || Math.abs(v[1]) > 0.001 || Math.abs(v[2]) > 0.001 || Math.abs(v[3] - 1) > 0.001) return true;
  }
  return false;
}

export function DeckFit({ deckRole = 'renter', style, children, ...props }: ViewProps & { deckRole?: Role }) {
  const { width, height } = useWindowDimensions();
  const metrics = useDeckTabMetrics(deckRole);
  const scroll = useContext(ScrollContext);
  const desktop = Platform.OS === 'web' && width >= 1024;
  const enabled = true;
  const root = useRef<any>(null);
  const parts = useRef<Record<Part, any>>({ photo: null, actions: null, helper: null });
  const [photoHeight, setPhotoHeight] = useState<number | undefined>(undefined);
  const baseCompact = desktop ? 0 : !enabled ? 0 : height >= 800 ? 0 : 2;
  const [compactState, setCompact] = useState(baseCompact);
  const compact = !enabled ? 0 : Math.max(baseCompact, compactState);
  const [cardMaxHeight, setCardMaxHeight] = useState<number | undefined>(undefined);
  const state = useRef({ desktop, enabled, metrics, scroll, photoHeight, compact, height });
  state.current = { desktop, enabled, metrics, scroll, photoHeight, compact, height };
  const timer = useRef<any>(null);
  const alive = useRef(true);

  const calculate = useCallback(async () => {
    timer.current = null;
    const s = state.current;
    if (!alive.current) return;
    if (!s.enabled) { setPhotoHeight(undefined); setCompact(0); return; }
    const photoNode = parts.current.photo;
    const endNode = parts.current.helper || parts.current.actions;
    if (!photoNode || !endNode) return;
    if (Platform.OS === 'web' && typeof photoNode.getBoundingClientRect === 'function' && webSwiping(photoNode)) return;
    const [photo, end, actions] = await Promise.all([measure(photoNode), measure(endNode), measure(parts.current.actions)]);
    if (!alive.current || !photo || !end || photo.width <= 0) return;
    if (parts.current.photo !== photoNode) return;
    const offset = Platform.OS === 'web' && typeof photoNode.getBoundingClientRect === 'function'
      ? webScroll(photoNode)
      : (s.scroll?.current || 0);
    const bottom = Math.max(end.bottom, actions?.bottom ?? end.bottom) + offset;
    if (s.desktop) {
      const desktopMax = Math.floor(photo.width * 3 / 4);
      const viewport = window.innerHeight;
      const card = photoNode.closest?.('[data-host-roommate-card="true"]') as HTMLElement | null;
      // Measure the natural content without the cap so clipped content is never mistaken for a fit.
      let naturalBottom = bottom;
      if (card) {
        const previous = card.style.maxHeight;
        card.style.maxHeight = '';
        const natural = card.getBoundingClientRect();
        const helperRect = endNode.getBoundingClientRect();
        const actionRect = parts.current.actions?.getBoundingClientRect();
        naturalBottom = Math.max(helperRect.bottom, actionRect?.bottom ?? helperRect.bottom) + offset;
        card.style.maxHeight = previous;
        const cap = Math.max(0, Math.floor(viewport - 24 - (natural.top + offset) - (naturalBottom - (natural.bottom + offset))));
        setCardMaxHeight((prev) => prev === cap ? prev : cap);
      }
      const desktopAvailable = Math.floor(viewport - 24 - naturalBottom + photo.height);
      if (desktopAvailable < desktopMax && s.compact < 2) {
        // First trim bio and tags; if still tight, reduce spacing before shrinking the photo.
        setCompact(s.compact + 1);
        return;
      }
      if (desktopAvailable < 120 && s.compact === 2) {
        setCompact(3);
        return;
      }
      const fitted = desktopAvailable < desktopMax ? Math.max(80, desktopAvailable) : undefined;
      setPhotoHeight((prev) => {
        if (prev === fitted) return prev;
        if (prev !== undefined && fitted !== undefined && Math.abs(prev - fitted) < 1) return prev;
        return fitted;
      });
      return;
    }
    const max = photo.width * 5 / 4;
    const available = Math.floor(s.metrics.top - 16 - bottom + photo.height);
    const minimum = deckMinimumPhotoHeight(s.height, photo.width);
    if (available < minimum && s.compact < 4) {
      // Tighten spacing and remove optional text before making the photo smaller than its minimum.
      setCompact(s.compact + 1);
      return;
    }
    const next = available < max - 0.5 || s.compact >= 1 ? Math.max(minimum, Math.min(available, Math.floor(max))) : undefined;
    setPhotoHeight((prev) => {
      if (prev === undefined && next === undefined) return prev;
      if (prev !== undefined && next !== undefined && Math.abs(prev - next) < 1 && prev >= minimum) return prev;
      return next;
    });
  }, []);

  const schedule = useCallback(() => {
    if (!alive.current || timer.current) return;
    timer.current = setTimeout(() => { void calculate(); }, 30);
  }, [calculate]);

  const viewport = width + 'x' + height;
  useEffect(() => {
    setCompact(0);
    schedule();
  }, [viewport, schedule]);

  useEffect(() => { schedule(); }, [metrics.top, metrics.bottomPadding, photoHeight, compact, enabled, schedule]);

  useEffect(() => {
    alive.current = true;
    schedule();
    let cleanup = () => {};
    if (Platform.OS === 'web' && root.current && typeof root.current.getBoundingClientRect === 'function') {
      const el = root.current as HTMLElement;
      const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(schedule) : null;
      for (let p: HTMLElement | null = el; p; p = p.parentElement) ro?.observe(p);
      const mo = new MutationObserver(schedule);
      // Observe the scroll content so banners and controls above the deck also trigger a new fit.
      let container: HTMLElement = el.parentElement || el;
      for (let p: HTMLElement | null = el.parentElement; p; p = p.parentElement) {
        const oy = getComputedStyle(p).overflowY;
        if (oy === 'auto' || oy === 'scroll') { container = p; break; }
      }
      mo.observe(container, { childList: true, subtree: true, characterData: true });
      el.addEventListener('load', schedule, true);
      el.addEventListener('transitionend', schedule);
      document.fonts?.ready?.then(schedule).catch(() => {});
      window.addEventListener('resize', schedule);
      cleanup = () => {
        ro?.disconnect();
        mo.disconnect();
        el.removeEventListener('load', schedule, true);
        el.removeEventListener('transitionend', schedule);
        window.removeEventListener('resize', schedule);
      };
    }
    return () => {
      alive.current = false;
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
      cleanup();
    };
  }, [schedule]);

  const lastPhoto = useRef<any>(null);
  const register = useCallback((part: Part, node: any) => {
    if (parts.current[part] !== node) {
      parts.current[part] = node;
      if (part === 'photo' && node) {
        if (lastPhoto.current && lastPhoto.current !== node) setCompact(0);
        lastPhoto.current = node;
      }
      schedule();
    }
  }, [schedule]);

  const value = useMemo(() => enabled ? { desktop, cardMaxHeight: desktop ? cardMaxHeight : undefined, photoHeight, compact, viewportHeight: height, register, schedule } : null,
    [desktop, cardMaxHeight, enabled, photoHeight, compact, height, register, schedule]);

  return (
    <DeckFitContext.Provider value={value}>
      <View {...props} ref={root} collapsable={false} style={style}
        onLayout={(e) => { props.onLayout?.(e); schedule(); }}
        {...(Platform.OS === 'web' ? ({ dataSet: { deckFit: 'true' } } as any) : {})}>
        <DeckCompactContext.Provider value={!!value && !desktop}>{children}</DeckCompactContext.Provider>
      </View>
    </DeckFitContext.Provider>
  );
}

export function DeckFitDisabled({ children }: { children: React.ReactNode }) {
  return <DeckFitContext.Provider value={null}><DeckCompactContext.Provider value={false}>{children}</DeckCompactContext.Provider></DeckFitContext.Provider>;
}

export function useDeckFit() {
  return useContext(DeckFitContext);
}

export function useDeckFitPart(part: Part, external?: React.MutableRefObject<any>) {
  const fit = useContext(DeckFitContext);
  const register = fit?.register;
  const ref = useCallback((node: any) => {
    if (external) external.current = node;
    register?.(part, node);
  }, [external, register, part]);
  return { fit, ref };
}
