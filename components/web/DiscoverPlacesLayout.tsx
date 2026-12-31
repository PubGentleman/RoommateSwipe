import React, { useEffect, useRef, useState } from 'react';
import { View, Text, Pressable, StyleSheet, TextInput, Platform, useWindowDimensions } from 'react-native';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { createPortal } = require('react-dom') as { createPortal: (node: React.ReactNode, container: Element) => React.ReactNode };
import { Feather } from '@expo/vector-icons';
import { WebBrandLogo } from '../WebBrandLogo';
import { Avatar } from '../../screens/web/_shell';
import { desktopQuickLabels, type DesktopPopover, type QuickAnchor } from '../placesFilters/PlacesFiltersPanel';
import type { PlacesFilterState } from '../../utils/placesFilters/model';
import { PLACES_SEARCH_PLACEHOLDER } from '../../constants/mapPinSpec';

/**
 * DES-66 (Designer, Dec 31 2026): shared Discover / Places layout for signed-out /discover (WebDiscoverScreen hub)
 * and the signed-in Discover tab (standalone WebExploreScreen). Visuals follow DISCOVER-SPEC.md exactly.
 */

const DISPLAY = Platform.OS === 'web' ? ({ fontFamily: "'Plus Jakarta Sans', Inter, system-ui, sans-serif" } as any) : {};
const BODY = Platform.OS === 'web' ? ({ fontFamily: "'Inter', system-ui, sans-serif" } as any) : {};
const POINTER = Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : {};

export const DISCOVER_TITLE = 'Places in NYC';
export const DISCOVER_APARTMENTS_TITLE = 'Apartments in NYC';

// ---- Signed-in desktop: hide the marketplace top bar while a Places screen is mounted (spec 2.1). ----
let placesMounted = 0;
const placesListeners = new Set<() => void>();
export function useDiscoverPlacesChromeActive(active: boolean) {
  useEffect(() => {
    if (!active) return;
    placesMounted += 1;
    placesListeners.forEach((l) => l());
    return () => {
      placesMounted -= 1;
      placesListeners.forEach((l) => l());
    };
  }, [active]);
}
export function useDiscoverPlacesChrome(): boolean {
  const [on, setOn] = useState(placesMounted > 0);
  useEffect(() => {
    const l = () => setOn(placesMounted > 0);
    placesListeners.add(l);
    l();
    return () => { placesListeners.delete(l); };
  }, []);
  return on;
}

export type DiscoverSortKey = 'fit' | 'newest' | 'price_asc' | 'price_desc';
export const DISCOVER_SORT_OPTIONS: { key: DiscoverSortKey; label: string }[] = [
  { key: 'fit', label: 'Best fit' },
  { key: 'newest', label: 'Newest' },
  { key: 'price_asc', label: 'Price: Low → High' },
  { key: 'price_desc', label: 'Price: High → Low' },
];
export function discoverSortLabel(k: DiscoverSortKey) {
  return DISCOVER_SORT_OPTIONS.find((o) => o.key === k)?.label ?? 'Newest';
}

function PiAskButton({ onPress }: { onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel="Ask Pi" testID="discover-ask-pi" style={[d.btn40, d.piBtn]}>
      <Text style={d.piGlyph}>π</Text>
      <Text style={d.piText}>Ask Pi</Text>
    </Pressable>
  );
}

export function DiscoverMapButton({ mapOpen, onPress, height = 40 }: { mapOpen: boolean; onPress: () => void; height?: number }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={mapOpen ? 'Show list view' : 'Show map view'}
      accessibilityState={{ selected: mapOpen }}
      testID="places-map-toggle"
      style={[d.btn40, d.mapBtn, { height, minHeight: height }, mapOpen && d.mapBtnOn]}
    >
      <Feather name={mapOpen ? 'list' : 'map'} size={16} color="#111111" />
      <Text style={d.mapText}>{mapOpen ? 'List' : 'Map'}</Text>
    </Pressable>
  );
}

/** Desktop (≥768) header row, 64px. */
export function DiscoverHeaderRow({
  title = DISCOVER_TITLE,
  signedIn,
  width,
  search,
  onSearchChange,
  onAskPi,
  mapOpen,
  onToggleMap,
  onSignIn,
  onSignUp,
  onNotifications,
  onProfile,
  initials,
}: {
  title?: string;
  signedIn: boolean;
  width: number;
  search: string;
  onSearchChange: (q: string) => void;
  onAskPi: () => void;
  mapOpen: boolean;
  onToggleMap: () => void;
  onSignIn: () => void;
  onSignUp: () => void;
  onNotifications: () => void;
  onProfile: () => void;
  initials: string;
}) {
  const placeholder = width >= 1280 ? PLACES_SEARCH_PLACEHOLDER : 'Search NYC';
  return (
    <View style={[d.header, { paddingHorizontal: signedIn ? 20 : 24 }]} testID="discover-header-row">
      {!signedIn ? (
        <View testID="discover-header-logo"><WebBrandLogo height={28} tone="onLight" /></View>
      ) : null}
      <Text role="heading" aria-level={1} style={d.title} testID="discover-places-title">{title}</Text>
      <View style={d.searchPill}>
        <Feather name="search" size={16} color="#5F6368" />
        <TextInput
          placeholder={placeholder}
          placeholderTextColor="#5F6368"
          value={search}
          onChangeText={onSearchChange}
          accessibilityLabel="Search places"
          testID="discover-header-search"
          style={d.searchInput as any}
        />
        {search.trim().length > 0 ? (
          <Pressable onPress={() => onSearchChange('')} hitSlop={8} accessibilityRole="button" accessibilityLabel="Clear search">
            <Feather name="x" size={16} color="#111111" />
          </Pressable>
        ) : null}
      </View>
      <View style={d.actions}>
        <PiAskButton onPress={onAskPi} />
        <DiscoverMapButton mapOpen={mapOpen} onPress={onToggleMap} />
        {signedIn ? (
          <>
            <Pressable onPress={onNotifications} accessibilityRole="button" accessibilityLabel="Notifications" testID="discover-header-bell" style={d.bell}>
              <Feather name="bell" size={18} color="#4A4F55" />
            </Pressable>
            <Pressable onPress={onProfile} accessibilityRole="button" accessibilityLabel="Profile" testID="discover-header-avatar">
              <Avatar initials={initials} size={40} />
            </Pressable>
          </>
        ) : (
          <>
            <Pressable onPress={onSignIn} accessibilityRole="button" accessibilityLabel="Sign in" testID="desktop-header-signin" style={[d.btn40, d.ghostBtn]}>
              <Text style={d.ghostText}>Sign in</Text>
            </Pressable>
            <Pressable onPress={onSignUp} accessibilityRole="button" accessibilityLabel="Sign up" testID="desktop-header-signup" style={[d.btn40, d.coralBtn]}>
              <Text style={d.coralText}>Sign up</Text>
            </Pressable>
          </>
        )}
      </View>
    </View>
  );
}

/** Sort dropdown: button shows the active sort; options Fit, Newest, Price low→high, Price high→low. */
export function DiscoverSortDropdown({
  value,
  onChange,
  height = 36,
  shortLabel = false,
  onEditFit,
}: {
  value: DiscoverSortKey;
  onChange: (k: DiscoverSortKey) => void;
  height?: number;
  shortLabel?: boolean;
  onEditFit?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const label = discoverSortLabel(value);
  return (
    <View style={{ position: 'relative', zIndex: 50 }}>
      <Pressable
        onPress={() => setOpen((v) => !v)}
        accessibilityRole="button"
        accessibilityLabel={'Sort: ' + label}
        {...({ 'aria-haspopup': 'listbox', 'aria-expanded': open } as any)}
        testID="discover-sort-button"
        style={[d.chip, { height, minHeight: height }]}
      >
        <Text style={d.chipText}>{shortLabel ? label : 'Sort: ' + label}</Text>
        <Text style={d.chipText} aria-hidden>▾</Text>
      </Pressable>
      {open ? (
        <>
          <Pressable onPress={() => setOpen(false)} style={d.menuBackdrop as any} accessibilityLabel="Close sort menu" />
          <View style={d.menu as any} accessibilityRole={'listbox' as any} testID="discover-sort-menu">
            {DISCOVER_SORT_OPTIONS.map((o) => {
              const on = o.key === value;
              return (
                o.key === 'fit' && onEditFit ? (
                  <View key={o.key} style={[d.menuItem, on && d.menuItemOn, { paddingHorizontal: 0, gap: 0 }]}>
                    <Pressable
                      onPress={() => { onChange(o.key); setOpen(false); }}
                      accessibilityRole={'option' as any}
                      accessibilityState={{ selected: on }}
                      testID={'discover-sort-' + o.key}
                      style={[{ paddingLeft: 14, paddingRight: 8, alignSelf: 'stretch', justifyContent: 'center' }, POINTER]}
                    >
                      <Text style={d.menuText}>{o.label}</Text>
                    </Pressable>
                    <Pressable
                      onPress={() => { setOpen(false); onEditFit(); }}
                      accessibilityRole="link"
                      accessibilityLabel="Edit what matters to you"
                      testID="discover-sort-edit-fit"
                      style={[{ alignSelf: 'stretch', justifyContent: 'center', paddingRight: 14 }, POINTER]}
                    >
                      <Text style={[d.menuText, { color: '#C62F28' }]}>Edit</Text>
                    </Pressable>
                    <Pressable
                      onPress={() => { onChange(o.key); setOpen(false); }}
                      accessibilityLabel={o.label}
                      tabIndex={-1}
                      style={[{ flex: 1, alignSelf: 'stretch', paddingRight: 14, alignItems: 'flex-end', justifyContent: 'center' }, POINTER]}
                    >
                      {on ? <Feather name="check" size={14} color="#111111" /> : null}
                    </Pressable>
                  </View>
                ) : (
                <Pressable
                  key={o.key}
                  onPress={() => { onChange(o.key); setOpen(false); }}
                  accessibilityRole={'option' as any}
                  accessibilityState={{ selected: on }}
                  testID={'discover-sort-' + o.key}
                  style={[d.menuItem, on && d.menuItemOn]}
                >
                  <Text style={d.menuText}>{o.label}</Text>
                  {on ? <Feather name="check" size={14} color="#111111" /> : null}
                </Pressable>
                )
              );
            })}
          </View>
        </>
      ) : null}
    </View>
  );
}

/** Desktop combined filter + sort row, 44px, margin-top 12. */
export function DiscoverFilterSortRow({
  signedIn,
  width,
  tab,
  onTab,
  filters,
  openPopover,
  onOpenPopover,
  resultLabel,
  sort,
  onSort,
  onEditFit,
  padH,
}: {
  signedIn: boolean;
  width: number;
  tab: 'all' | 'saved' | 'foryou';
  onTab: (t: 'all' | 'saved') => void;
  filters: PlacesFilterState;
  openPopover: DesktopPopover | null;
  onOpenPopover: (which: DesktopPopover, anchor: QuickAnchor | null) => void;
  resultLabel: string;
  sort: DiscoverSortKey;
  onSort: (k: DiscoverSortKey) => void;
  onEditFit?: () => void;
  padH: number;
}) {
  const labels = desktopQuickLabels(filters);
  const rowRef = useRef<View>(null);
  const chipRefs = useRef<Partial<Record<DesktopPopover, any>>>({});
  const press = (which: DesktopPopover) => {
    const row: any = rowRef.current;
    const chip: any = chipRefs.current[which];
    if (row && typeof row.measureInWindow === 'function' && chip && typeof chip.measureInWindow === 'function') {
      row.measureInWindow((_rx: number, ry: number, _rw: number, rh: number) => {
        chip.measureInWindow((cx: number) => {
          const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
          const w = which === 'more' ? 0 : 380;
          onOpenPopover(which, { top: ry + rh + 6, left: Math.max(16, Math.min(cx, vw - w - 16)) });
        });
      });
    } else onOpenPopover(which, null);
  };
  const hidePetsMove = width >= 1024 && width < 1280;
  const hideAllSaved = signedIn && width < 1100;
  const order: DesktopPopover[] = ['areas', 'price', 'beds', 'pets', 'movein'];
  return (
    <View ref={rowRef} style={[d.filterRow, { paddingHorizontal: padH }]} testID="discover-filter-sort-row">
      {!hideAllSaved ? (
        <View style={d.segment} accessibilityRole="tablist" testID="discover-all-saved">
          {(['all', 'saved'] as const).map((t) => {
            const on = tab === t;
            return (
              <Pressable
                key={t}
                onPress={() => onTab(t)}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                aria-selected={on}
                testID={'discover-tab-' + t}
                style={[d.segmentBtn, on && d.segmentBtnOn]}
              >
                <Text style={[d.segmentText, on && d.segmentTextOn]}>{t === 'all' ? 'All' : 'Saved'}</Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
      {order.filter((k) => !(hidePetsMove && (k === 'pets' || k === 'movein'))).map((k) => {
        const on = labels[k].on || openPopover === k;
        return (
          <Pressable
            key={k}
            ref={(el: any) => { chipRefs.current[k] = el; }}
            onPress={() => press(k)}
            accessibilityRole="button"
            {...({ 'aria-haspopup': 'dialog', 'aria-expanded': openPopover === k } as any)}
            style={[d.chip, on && d.chipOn]}
            testID={'places-quick-' + k}
          >
            <Text style={[d.chipText, on && d.chipTextOn]}>{labels[k].label}</Text>
            <Text style={[d.chipText, on && d.chipTextOn]} aria-hidden>▾</Text>
          </Pressable>
        );
      })}
      <Pressable
        ref={(el: any) => { chipRefs.current.more = el; }}
        onPress={() => press('more')}
        accessibilityRole="button"
        {...({ 'aria-haspopup': 'dialog' } as any)}
        style={d.morePill}
        testID="places-quick-more"
      >
        <Text style={d.moreText}>{labels.more.label}</Text>
      </Pressable>
      <View style={{ flex: 1 }} />
      <Text style={d.count} testID="discover-results-count">{resultLabel}</Text>
      <DiscoverSortDropdown value={sort} onChange={onSort} onEditFit={onEditFit} />
    </View>
  );
}

const NUDGE_DISMISS_KEY = 'rhome.discoverSignupNudge.dismissedAt';
const NUDGE_DISMISS_MS = 7 * 24 * 60 * 60 * 1000;

function readNudgeDismissed(): boolean {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return false;
  try {
    const raw = window.localStorage.getItem(NUDGE_DISMISS_KEY);
    if (!raw) return false;
    const at = Number(raw);
    if (Number.isFinite(at) && at > 0 && Date.now() - at < NUDGE_DISMISS_MS) return true;
    window.localStorage.removeItem(NUDGE_DISMISS_KEY);
    return false;
  } catch {
    return false;
  }
}

/** Dismissing either inline nudge hides both for 7 days. */
export function useDiscoverNudgeDismissal() {
  const [dismissed, setDismissed] = useState<boolean>(readNudgeDismissed);
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const sync = (e: StorageEvent) => { if (e.key === NUDGE_DISMISS_KEY || e.key === null) setDismissed(readNudgeDismissed()); };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);
  const dismiss = () => {
    setDismissed(true);
    try {
      if (Platform.OS === 'web' && typeof window !== 'undefined') window.localStorage.setItem(NUDGE_DISMISS_KEY, String(Date.now()));
    } catch { /* still hidden for this visit */ }
  };
  return { dismissed, dismiss };
}

/** Signed-out inline sign-up nudge (never a modal). */
export function DiscoverSignupNudge({ mobile, onSignIn, onSignUp, onDismiss }: { mobile: boolean; onSignIn: () => void; onSignUp: () => void; onDismiss: () => void }) {
  const dismissButton = (
    <Pressable
      onPress={onDismiss}
      accessibilityRole="button"
      accessibilityLabel="Dismiss"
      testID="discover-nudge-dismiss"
      style={[{ width: 44, height: 44, flexShrink: 0, alignItems: 'center', justifyContent: 'center' }, POINTER]}
    >
      <Feather name="x" size={20} color="#111111" />
    </Pressable>
  );
  const copy = (
    <View style={{ flex: 1, minWidth: 0 }}>
      <Text style={d.nudgeTitle}>Save places and message hosts directly.</Text>
      <Text style={d.nudgeSub}>Free to start for hosts and renters.</Text>
    </View>
  );
  return (
    <View style={[d.nudge, mobile && d.nudgeMobile]} testID="discover-signup-nudge">
      {mobile ? (
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>{copy}{dismissButton}</View>
      ) : copy}
      {!mobile ? (
        <Pressable onPress={onSignIn} accessibilityRole="button" accessibilityLabel="Sign in" testID="discover-nudge-signin" style={[d.btn40, d.ghostBtn]}>
          <Text style={d.ghostText}>Sign in</Text>
        </Pressable>
      ) : null}
      <Pressable onPress={onSignUp} accessibilityRole="button" accessibilityLabel="Sign up" testID="discover-nudge-signup" style={[d.btn40, d.coralBtn, mobile && { alignSelf: 'flex-start' }]}>
        <Text style={d.coralText}>Sign up</Text>
      </Pressable>
      {mobile ? null : dismissButton}
    </View>
  );
}

/** Mobile strip: Filters · Sort · Map (44px controls). */
export function DiscoverMobileSort({ value, onChange, onEditFit }: { value: DiscoverSortKey; onChange: (k: DiscoverSortKey) => void; onEditFit?: () => void }) {
  const { width } = useWindowDimensions();
  return <DiscoverSortDropdown value={value} onChange={onChange} height={44} shortLabel={width < 360} onEditFit={onEditFit} />;
}

/** Signed-out mobile header (52px) — logo · Sign in · Sign up. */
export function DiscoverSignedOutMobileHeader({ onSignIn, onSignUp }: { onSignIn: () => void; onSignUp: () => void }) {
  return (
    <View style={d.mHeader} testID="discover-signedout-mobile-header">
      <WebBrandLogo height={24} tone="onLight" />
      <View style={{ flex: 1 }} />
      <Pressable onPress={onSignIn} accessibilityRole="button" accessibilityLabel="Sign in" testID="mobile-header-signin" style={[d.btn40, d.ghostBtn]}>
        <Text style={d.ghostText}>Sign in</Text>
      </Pressable>
      <Pressable onPress={onSignUp} accessibilityRole="button" accessibilityLabel="Sign up" testID="mobile-header-signup" style={[d.btn40, d.coralBtn]}>
        <Text style={d.coralText}>Sign up</Text>
      </Pressable>
    </View>
  );
}

/** Signed-out mobile collapsed mini bar (44px, fixed) — logo · Search NYC · Sign up. */
export function DiscoverSignedOutMiniBar({
  visible,
  search,
  onSearchChange,
  onSignUp,
}: {
  visible: boolean;
  search: string;
  onSearchChange: (q: string) => void;
  onSignUp: () => void;
}) {
  const reduce = Platform.OS === 'web' && typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  // The Discover mobile scroll container is transformed, so a fixed bar inside it would scroll away; portal it to <body>.
  const bar = (
    <View
      pointerEvents={visible ? 'auto' : 'none'}
      testID="discover-signedout-mini-bar"
      style={[
        d.miniBar as any,
        Platform.OS === 'web' ? ({ transition: reduce ? 'none' : 'opacity 160ms ease, transform 160ms ease' } as any) : null,
        { opacity: visible ? 1 : 0, transform: [{ translateY: visible || reduce ? 0 : -8 }] },
      ]}
    >
      <WebBrandLogo height={24} tone="onLight" />
      <View style={d.miniSearch}>
        <Feather name="search" size={16} color="#5F6368" />
        <TextInput
          placeholder="Search NYC"
          placeholderTextColor="#5F6368"
          value={search}
          onChangeText={onSearchChange}
          accessibilityLabel="Search NYC"
          testID="discover-mini-search"
          style={d.miniSearchInput as any}
        />
      </View>
      <Pressable onPress={onSignUp} accessibilityRole="button" accessibilityLabel="Sign up" testID="mini-bar-signup" style={[d.btn40, d.coralBtn, { height: 36, minHeight: 36 }]}>
        <Text style={d.coralText}>Sign up</Text>
      </Pressable>
    </View>
  )
  if (Platform.OS === 'web' && typeof document !== 'undefined') return createPortal(bar, document.body) as any;
  return bar;
}

/** Tracks whether the signed-out mobile page has scrolled past the 52px header (capture-phase, any scroll container). */
export function useScrolledPastHeader(enabled: boolean, threshold = 52) {
  const [past, setPast] = useState(false);
  useEffect(() => {
    if (!enabled || Platform.OS !== 'web' || typeof document === 'undefined') { setPast(false); return; }
    const onScroll = (e: Event) => {
      const t: any = e.target;
      const y = t === document || t === document.documentElement || t === document.body ? (window.scrollY || 0) : (t?.scrollTop ?? 0);
      setPast(y > threshold);
    };
    document.addEventListener('scroll', onScroll, true);
    return () => document.removeEventListener('scroll', onScroll, true);
  }, [enabled, threshold]);
  return past;
}

const HAIR = 'rgba(17,17,17,0.08)';
const d = StyleSheet.create({
  header: {
    height: 64, backgroundColor: '#FFFFFF', flexDirection: 'row', alignItems: 'center', gap: 12,
    borderBottomWidth: 1, borderBottomColor: 'rgba(17,17,17,0.06)', zIndex: 20,
    ...(Platform.OS === 'web' ? ({ position: 'sticky', top: 0 } as any) : {}),
  },
  title: { fontSize: 22, fontWeight: '800', color: '#111111', ...DISPLAY, ...(Platform.OS === 'web' ? ({ whiteSpace: 'nowrap' } as any) : {}) },
  searchPill: {
    flex: 1, minWidth: 0, height: 44, borderRadius: 999, backgroundColor: '#F2F3F5',
    flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14,
  },
  searchInput: { flex: 1, minWidth: 0, height: 44, fontSize: 16, color: '#111111', paddingVertical: 0, ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : {}), ...BODY },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  btn40: { height: 40, minHeight: 40, paddingHorizontal: 14, borderRadius: 999, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, flexShrink: 0, ...POINTER },
  piBtn: { borderWidth: 1, borderColor: '#FF5A4A', backgroundColor: '#FFF1EF' },
  piGlyph: { color: '#111111', fontWeight: '800', fontSize: 16, ...DISPLAY },
  piText: { color: '#111111', fontWeight: '700', fontSize: 14, ...DISPLAY },
  mapBtn: { borderWidth: 1, borderColor: '#111111', backgroundColor: '#FFFFFF', paddingHorizontal: 14 },
  mapBtnOn: { backgroundColor: '#FF5A4A', borderColor: '#FF5A4A' },
  mapText: { fontSize: 14, fontWeight: '700', color: '#111111', ...DISPLAY },
  ghostBtn: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: 'rgba(17,17,17,0.12)' },
  ghostText: { fontSize: 14, fontWeight: '700', color: '#111111', ...DISPLAY },
  coralBtn: { backgroundColor: '#FF5A4A' },
  coralText: { fontSize: 14, fontWeight: '800', color: '#111111', ...DISPLAY },
  bell: { width: 44, height: 44, borderRadius: 999, alignItems: 'center', justifyContent: 'center', ...POINTER },
  filterRow: { height: 44, marginTop: 12, flexDirection: 'row', alignItems: 'center', gap: 8, width: '100%', zIndex: 15 },
  segment: { height: 36, flexDirection: 'row', alignItems: 'center', backgroundColor: '#FFFFFF', borderRadius: 999, borderWidth: 1, borderColor: HAIR, padding: 2 },
  segmentBtn: { height: 30, paddingHorizontal: 12, borderRadius: 999, alignItems: 'center', justifyContent: 'center', ...POINTER },
  segmentBtnOn: { backgroundColor: '#FFF1EF' },
  segmentText: { fontSize: 14, fontWeight: '600', color: '#4A4F55', ...BODY },
  segmentTextOn: { color: '#C62F28', fontWeight: '700' },
  chip: { height: 36, minHeight: 36, paddingHorizontal: 14, borderRadius: 999, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: HAIR, flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 0, ...POINTER },
  chipOn: { backgroundColor: '#111111', borderColor: '#111111' },
  chipText: { fontSize: 14, fontWeight: '600', color: '#111111', ...BODY },
  chipTextOn: { color: '#FFFFFF', fontWeight: '700' },
  morePill: { height: 36, minHeight: 36, paddingHorizontal: 14, borderRadius: 999, backgroundColor: '#111111', flexDirection: 'row', alignItems: 'center', flexShrink: 0, ...POINTER },
  moreText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700', ...BODY },
  count: { fontSize: 14, color: '#5F6368', marginRight: 4, ...BODY, ...(Platform.OS === 'web' ? ({ whiteSpace: 'nowrap' } as any) : {}) },
  menuBackdrop: { position: 'fixed' as any, top: 0, left: 0, right: 0, bottom: 0, zIndex: 60 },
  menu: {
    position: 'absolute', top: '100%', right: 0, marginTop: 6, minWidth: 200, backgroundColor: '#FFFFFF', borderRadius: 12,
    borderWidth: 1, borderColor: HAIR, paddingVertical: 6, zIndex: 61,
    ...(Platform.OS === 'web' ? ({ boxShadow: '0 8px 24px rgba(17,17,17,0.12)' } as any) : {}),
  },
  menuItem: { height: 44, minHeight: 44, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, ...POINTER },
  menuItemOn: { backgroundColor: '#FFF1EF' },
  menuText: { fontSize: 16, fontWeight: '500', color: '#111111', ...BODY },
  nudge: {
    width: '100%', flexBasis: '100%' as any, flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: '#FFF1EF', borderWidth: 1, borderColor: 'rgba(255,90,74,0.25)', borderRadius: 16,
    paddingVertical: 12, paddingHorizontal: 16, marginBottom: 16,
  },
  // Mobile nudge in Designer's after-signedout-390-full render: stacked, no heart circle, Sign up below the copy.
  nudgeMobile: { flexDirection: 'column', alignItems: 'stretch', gap: 10 },
  nudgeTitle: { fontSize: 16, fontWeight: '800', color: '#111111', ...DISPLAY },
  nudgeSub: { fontSize: 14, color: '#4A4F55', ...BODY },
  mHeader: {
    height: 52, backgroundColor: '#FFFFFF', flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16,
    borderBottomWidth: 1, borderBottomColor: 'rgba(17,17,17,0.06)',
  },
  miniBar: {
    position: 'fixed' as any, top: 0, left: 0, right: 0, height: 44, backgroundColor: '#FFFFFF', zIndex: 400,
    flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16,
    borderBottomWidth: 1, borderBottomColor: 'rgba(17,17,17,0.06)',
  },
  miniSearch: { flex: 1, minWidth: 0, height: 36, borderRadius: 999, backgroundColor: '#F2F3F5', flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12 },
  miniSearchInput: { flex: 1, minWidth: 0, height: 36, fontSize: 16, color: '#111111', paddingVertical: 0, ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : {}) },
});
