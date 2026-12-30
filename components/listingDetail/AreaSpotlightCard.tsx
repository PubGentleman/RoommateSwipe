import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';
import { apartmentDetailD3 } from './apartmentDetailD3';
import { BatchIcon } from './BatchIcons';
import { PI_DRAFT_COPY } from '../../constants/piDraftCopy';
import { BODY, BatchCard, DISPLAY, SpotlightBadge, TAP, ripple } from './BatchPrimitives';
import {
  SPOTLIGHT_CATEGORIES, buildAreaSpotlight, mapLegend, poiLabel, poiTime, spotlightPoint, toggleCategory,
  type AreaSpotlight, type SpotlightCategory, type SpotlightListing, type SpotlightPoi, type StoredSpotlight, type TravelTime,
} from '../../utils/areaSpotlight';
import { fetchPublicSpotlight, fetchSpotlightPlaces } from '../../services/areaSpotlightService';
import { fetchLiveCitiBike, type CitiBikeLive } from '../../services/citiBikeService';
import { registerAreaSpotlightTarget } from '../../utils/areaSpotlightFocus';
import { scrollNearestAncestor } from '../../utils/scrollNearestAncestor';
import { safeInitials } from '../../utils/displayName';

const catLabel = (c: SpotlightCategory) => SPOTLIGHT_CATEGORIES.find((x) => x.key === c)!.label;

function CatGlyph({ cat, size, bg, ink }: { cat: SpotlightCategory; size: number; bg: string; ink: string }) {
  const diamond = cat === 'bars';
  const radius = cat === 'groceries' ? { borderRadius: 8 } : cat === 'parks' ? { borderTopLeftRadius: size / 2, borderTopRightRadius: size / 2, borderBottomRightRadius: size / 2, borderBottomLeftRadius: 4 } : diamond ? { borderRadius: 6 } : { borderRadius: size / 2 };
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <View style={[{ position: 'absolute', width: diamond ? size * 0.8 : size, height: diamond ? size * 0.8 : size, backgroundColor: bg }, radius, diamond && { transform: [{ rotate: '45deg' }] }, cat === 'transit' && { borderWidth: 1.5, borderColor: ink }]} />
      <View style={{ position: 'relative', zIndex: 1 }}><BatchIcon name={cat} size={Math.round(size * 0.52)} color={ink} /></View>
    </View>
  );
}

function TimeLabel({ t, color }: { t: TravelTime; color: string }) {
  return (
    <View style={st.time}>
      <BatchIcon name={t.mode === 'walk' ? 'walk' : t.mode === 'car' ? 'car' : 'transit'} size={15} color={color} />
      <Text style={[st.timeText, { color }]} numberOfLines={1}>{t.label}</Text>
    </View>
  );
}

function SpotlightMap({ s, pois, desktop, isDark }: { s: AreaSpotlight; pois: SpotlightPoi[]; desktop: boolean; isDark?: boolean }) {
  const P = apartmentDetailD3(!!isDark);
  const [w, setW] = useState(0);
  const h = desktop ? 300 : 220;
  const width = w || 320;
  const cx = width / 2, cy = h / 2;
  const placed = useMemo(() => {
    const o = s.origin;
    if (!o) return [];
    const withPos = pois.filter((p) => p.lat != null && p.lng != null);
    const kx = Math.cos((o.lat * Math.PI) / 180);
    const rel = withPos.map((p) => ({ p, dx: (p.lng! - o.lng) * kx, dy: -(p.lat! - o.lat) }));
    const span = Math.max(0.002, ...rel.map((r) => Math.max(Math.abs(r.dx), Math.abs(r.dy))));
    const out: Array<{ p: SpotlightPoi; x: number; y: number }> = [];
    for (const r of rel) {
      let x = cx + (r.dx / span) * (width / 2 - 24);
      let y = cy + (r.dy / span) * (h / 2 - 22);
      // Nudge overlapping pins apart so each stays readable.
      for (let i = 0; i < 8; i++) {
        const hit = [{ x: cx, y: cy }, ...out].find((q) => Math.hypot(q.x - x, q.y - y) < 30);
        if (!hit) break;
        const a = Math.atan2(y - hit.y || 0.1, x - hit.x || 0.1) + i * 0.7;
        x = Math.min(width - 18, Math.max(18, x + Math.cos(a) * 16));
        y = Math.min(h - 18, Math.max(18, y + Math.sin(a) * 16));
      }
      out.push({ p: r.p, x, y });
    }
    return out;
  }, [s.origin, pois, width, h, cx, cy]);
  const legend = mapLegend(s);
  const cols = Math.ceil(width / 56) + 1;
  const rows = Math.ceil(h / 44);
  return (
    <View style={{ gap: 8 }}>
      <View style={[st.map, { height: h, borderColor: P.border }]} onLayout={(e) => setW(Math.round(e.nativeEvent.layout.width))} testID="as-map" accessibilityLabel={'Stylized map of ' + s.label + ' with the listing pin and nearby places'}>
        <Svg width={width} height={h} style={StyleSheet.absoluteFill}>
          <Rect x={0} y={0} width={width} height={h} fill="#EEF1EA" />
          {placed.filter((q) => q.p.category === 'parks').map((q) => <Rect key={'pk' + q.p.name} x={q.x - 40} y={q.y - 28} width={80} height={56} rx={8} fill="#D5E8C8" />)}
          {Array.from({ length: cols }, (_, i) => <Line key={'c' + i} x1={i * 56 + 20} y1={0} x2={i * 56 - 4} y2={h} stroke="#FFFFFF" strokeWidth={i % 4 === 1 ? 12 : 7} />)}
          {Array.from({ length: rows }, (_, i) => <Line key={'r' + i} x1={0} y1={i * 44 + 18} x2={width} y2={i * 44 + 32} stroke="#FFFFFF" strokeWidth={7} />)}
        </Svg>
        {placed.map(({ p, x, y }) => (
          <View key={p.category + p.name} style={[st.pin, { left: x - 13, top: y - 13 }]} accessible accessibilityLabel={catLabel(p.category) + ': ' + poiLabel(p) + ', ' + poiTime(p).label} testID={'as-map-pin-' + p.category}>
            <CatGlyph cat={p.category} size={26} bg="#111111" ink="#FFFFFF" />
          </View>
        ))}
        <View style={[st.pin, { left: cx - 20, top: cy - 20 }]} accessible accessibilityLabel="This listing" testID="map-listing-pin">
          <Svg width={40} height={40} viewBox="0 0 40 40">
            <Circle cx={20} cy={20} r={20} fill="#FF5A4A" fillOpacity={0.25} />
            <Path d="M20 36c-9-9-12-13-12-19a12 12 0 0 1 24 0c0 6-3 10-12 19z" fill="#FF5A4A" stroke="#FFFFFF" strokeWidth={2.5} />
            <Circle cx={20} cy={17} r={4.5} fill="#111111" />
          </Svg>
        </View>
      </View>
      <View style={st.legend} testID="map-legend">
        <Svg width={14} height={18} viewBox="0 0 24 30"><Path d="M12 29C3 18 1 14 1 10a11 11 0 0 1 22 0c0 4-2 8-11 19z" fill="#FF5A4A" stroke="#111111" strokeWidth={1.5} /></Svg>
        <Text style={[st.legendText, { color: P.ink2 }]} numberOfLines={1}>
          {legend[0]}{legend.length > 1 ? <Text style={{ color: P.muted }}>{' · ' + legend.slice(1).join(' · ')}</Text> : null}
        </Text>
      </View>
    </View>
  );
}

export interface AreaSpotlightViewProps {
  spotlight: AreaSpotlight;
  expanded: boolean;
  onExpandedChange: (v: boolean) => void;
  hostName?: string | null;
  desktop?: boolean;
  isDark?: boolean;
  loadingPlaces?: boolean;
}

export function AreaSpotlightView({ spotlight: s, expanded, onExpandedChange, hostName, desktop = false, isDark = false, loadingPlaces }: AreaSpotlightViewProps) {
  const P = apartmentDetailD3(isDark);
  const [active, setActive] = useState<SpotlightCategory[]>(SPOTLIGHT_CATEGORIES.map((c) => c.key));
  const [bike, setBike] = useState<CitiBikeLive | null>(null);
  const fade = useRef(new Animated.Value(1)).current;
  const expandRef = useRef<any>(null);
  const oLat = s.origin?.lat, oLng = s.origin?.lng;

  useEffect(() => {
    if (!expanded || oLat == null || oLng == null || !s.exactOrigin) return;
    let alive = true;
    fetchLiveCitiBike({ lat: oLat, lng: oLng }).then((b) => { if (alive) setBike(b); }).catch(() => {});
    return () => { alive = false; };
  }, [expanded, oLat, oLng, s.exactOrigin]);

  const setOpen = (v: boolean) => {
    onExpandedChange(v);
    AccessibilityInfo.isReduceMotionEnabled?.().then((reduce) => {
      if (reduce) return;
      fade.setValue(0);
      Animated.timing(fade, { toValue: 1, duration: 220, useNativeDriver: Platform.OS !== 'web' }).start();
    }).catch(() => {});
    if (!v) setTimeout(() => { try { expandRef.current?.focus?.(); } catch { /* ignore */ } }, 50);
  };

  const shown = useMemo(() => s.pois.filter((p) => active.includes(p.category)), [s.pois, active]);
  const chipBg = isDark ? P.chip : '#F2F3F5';

  const header = (
    <View style={st.head}>
      <SpotlightBadge />
      <Text style={[st.title, { color: P.ink }]} accessibilityRole="header" testID="as-neighborhood">{s.label}</Text>
    </View>
  );

  return (
    <BatchCard isDark={isDark} desktop={desktop} testID="area-spotlight">
      {expanded ? header : (
        <Pressable onPress={() => setOpen(true)} accessible={false} focusable={false} {...({ tabIndex: -1 } as any)}>{header}</Pressable>
      )}
      <Animated.View style={{ opacity: fade }}>
        {!expanded ? (
          <View>
            <Text style={[st.teaser, { color: P.ink2 }]} numberOfLines={2} testID="as-teaser">{s.teaser}</Text>
            {s.highlights.length ? (
              <View style={[st.highlights, desktop && st.highlightsDesk]} testID="as-highlights">
                {s.highlights.map((p) => (
                  <View key={p.category + p.name} style={[st.hchip, { backgroundColor: chipBg, borderColor: P.border }, !desktop && { borderRadius: 12 }]} testID="as-highlight-chip">
                    <BatchIcon name={p.category} size={15} color={P.ink2} />
                    <Text style={[st.hchipText, { color: P.ink }]}>
                      <Text style={{ fontWeight: '700' }}>{p.category === 'transit' ? poiLabel(p) : p.name}</Text>
                      {' · ' + poiTime(p).label}
                    </Text>
                  </View>
                ))}
              </View>
            ) : null}
            <View style={[st.foot, desktop && st.footDesk]}>
              <Text style={[st.attr, { color: P.muted }]} testID="as-attribution">{s.editedByHost ? PI_DRAFT_COPY.listingEdited : PI_DRAFT_COPY.listingGenerated}</Text>
              <Pressable
                ref={expandRef}
                onPress={() => setOpen(true)}
                style={[st.expand, { borderColor: isDark ? P.border : 'rgba(17,17,17,0.16)', backgroundColor: P.card }, desktop && { alignSelf: 'flex-end', marginLeft: 'auto' }]}
                android_ripple={ripple}
                accessibilityRole="button"
                accessibilityLabel="Explore neighborhood"
                accessibilityState={{ expanded: false }}
                {...({ 'aria-expanded': false } as any)}
                testID="as-expand"
              >
                <Text style={[st.expandText, { color: P.ink }]}>Explore neighborhood</Text>
                <BatchIcon name="down" size={18} color={P.link} />
              </Pressable>
            </View>
          </View>
        ) : (
          <View style={st.body} testID="as-body">
            <Text style={[st.writeup, { color: P.ink2 }]} testID="as-writeup">{s.writeup}</Text>
            <SpotlightMap s={s} pois={shown} desktop={desktop} isDark={isDark} />
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={st.chipScroll}
              contentContainerStyle={[st.chipRow, desktop && { gap: 6 }]}
              accessibilityLabel="Show places by category"
              testID="as-category-chips"
            >
              {SPOTLIGHT_CATEGORIES.map(({ key, label }) => {
                const on = active.includes(key);
                const ink = on ? '#FFFFFF' : '#111111';
                return (
                  <Pressable
                    key={key}
                    onPress={() => setActive((a) => toggleCategory(a, key))}
                    style={[st.chip, on ? st.chipOn : st.chipOff, desktop && { gap: 5, paddingLeft: 5, paddingRight: 10 }]}
                    android_ripple={ripple}
                    accessibilityRole="button"
                    accessibilityLabel={label}
                    accessibilityState={{ selected: on }}
                    {...({ 'aria-pressed': on } as any)}
                    testID={'as-category-chip-' + key}
                  >
                    <CatGlyph cat={key} size={desktop ? 24 : 30} bg={on ? 'rgba(255,255,255,0.16)' : '#F2F3F5'} ink={ink} />
                    <Text style={[st.chipText, { color: ink }, desktop && { fontSize: 14 }]} numberOfLines={1}>{label}</Text>
                    {on && !desktop ? <BatchIcon name="check" size={15} color="#FFFFFF" strokeWidth={2.6} /> : null}
                  </Pressable>
                );
              })}
            </ScrollView>
            <View testID="as-poi-list">
              {SPOTLIGHT_CATEGORIES.filter((c) => active.includes(c.key)).map(({ key, label }, gi) => {
                const rows = shown.filter((p) => p.category === key);
                const showBike = key === 'transit' && !!bike;
                return (
                  <View key={key} style={[st.group, gi > 0 && { borderTopWidth: 1, borderTopColor: P.border, paddingTop: 10 }]} testID={'as-poi-group-' + key}>
                    <View style={st.groupHead}>
                      <CatGlyph cat={key} size={26} bg={chipBg} ink={P.ink} />
                      <Text style={[st.groupTitle, { color: P.ink }]}>{label}</Text>
                    </View>
                    {rows.map((p) => (
                      <View key={p.name} style={st.row} testID="as-poi-row">
                        <Text style={[st.rowName, { color: P.ink }]}>{poiLabel(p)}</Text>
                        <TimeLabel t={poiTime(p)} color={P.ink2} />
                      </View>
                    ))}
                    {!rows.length && !showBike ? (
                      <Text style={[st.empty, { color: P.muted }]}>{loadingPlaces && key !== 'transit' ? 'Looking up nearby places…' : 'None listed nearby yet'}</Text>
                    ) : null}
                    {showBike && bike ? (
                      <View style={[st.citi, { backgroundColor: chipBg }]} testID="as-citibike-row">
                        <View style={st.citiMain}>
                          <View style={st.citiIcon}><BatchIcon name="bike" size={15} strokeWidth={2.2} /></View>
                          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                            <View style={st.live}>
                              <View style={[st.liveDot, { backgroundColor: P.dealGreen }]} />
                              <Text style={[st.liveText, { color: P.dealGreen }]}>Live CitiBike</Text>
                            </View>
                            <Text style={[st.rowName, { color: P.ink, flex: undefined }]}>{bike.name} · CitiBike</Text>
                          </View>
                        </View>
                        <View style={st.citiStat} testID="citibike-status"><Text style={st.citiStatText}>{bike.statusLabel}</Text></View>
                        <TimeLabel t={bike.time} color={P.ink2} />
                      </View>
                    ) : null}
                  </View>
                );
              })}
            </View>
            {s.hostNote ? (
              <View style={[st.note, { backgroundColor: chipBg, borderColor: P.border }]} testID="as-host-note">
                <View style={st.noteHead}>
                  <View style={st.avatar}><Text style={st.avatarText}>{safeInitials(hostName || 'Host')}</Text></View>
                  <Text style={[st.noteLabel, { color: P.ink }]}>Host's neighborhood note</Text>
                </View>
                <Text style={[st.noteText, { color: P.ink }]}>{s.hostNote}</Text>
              </View>
            ) : null}
            {s.development ? (
              <View style={[st.dev, { backgroundColor: chipBg }]} testID="as-development">
                <BatchIcon name="building" size={17} color={P.ink2} />
                <Text style={[st.devText, { color: P.ink2 }]}><Text style={{ fontWeight: '700', color: P.ink }}>Public development: </Text>{s.development}</Text>
              </View>
            ) : null}
            <Pressable onPress={() => setOpen(false)} style={st.less} android_ripple={ripple} accessibilityRole="button" accessibilityLabel="Show less" accessibilityState={{ expanded: true }} {...({ 'aria-expanded': true } as any)} testID="as-collapse">
              <Text style={[st.lessText, { color: P.link }]}>Show less</Text>
              <BatchIcon name="up" size={18} color={P.link} />
            </Pressable>
          </View>
        )}
      </Animated.View>
    </BatchCard>
  );
}

/** Renter-facing Area Spotlight for a listing. Hidden when the host turned it off or the listing has no location. */
export function AreaSpotlightCard({ listing, hostName, desktop, isDark }: { listing: SpotlightListing; hostName?: string | null; desktop?: boolean; isDark?: boolean }) {
  const point = spotlightPoint(listing);
  const lat = point?.lat, lng = point?.lng;
  const [stored, setStored] = useState<StoredSpotlight | null | undefined>(undefined);
  const [places, setPlaces] = useState<SpotlightPoi[]>([]);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    let alive = true;
    setStored(undefined); setExpanded(false);
    fetchPublicSpotlight(listing.id || '').then((r) => { if (alive) setStored(r); });
    return () => { alive = false; };
  }, [listing.id]);

  useEffect(() => {
    if (lat == null || lng == null || stored === undefined || stored?.status === 'hidden') return;
    if (stored?.pois?.some((p) => p.category !== 'transit')) { setPlaces([]); setLoading(false); return; }
    let alive = true;
    setLoading(true); setPlaces([]);
    fetchSpotlightPlaces({ lat, lng }).then((p) => { if (alive) { setPlaces(p); setLoading(false); } });
    return () => { alive = false; };
  }, [lat, lng, stored]);

  const spotlight = useMemo(() => buildAreaSpotlight(listing, places, stored), [listing, places, stored]);
  const cardRef = useRef<any>(null);
  const shown = !!point && stored !== undefined && stored?.status !== 'hidden';
  // Lets the Location mini map open this card (expand + scroll into view).
  useEffect(() => {
    if (!shown) return;
    return registerAreaSpotlightTarget({
      open: () => {
        setExpanded(true);
        setTimeout(() => {
          try {
            const node: any = cardRef.current;
            if (Platform.OS === 'web') {
              const el: any = node && typeof node.scrollIntoView === 'function' ? node : null;
              el?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
            } else if (node?.measureInWindow) {
              node.measureInWindow((_x: number, y: number) => {
                if (Number.isFinite(y)) scrollNearestAncestor(node, y);
              });
            }
          } catch { /* scrolling is best effort */ }
        }, 80);
      },
    });
  }, [shown]);
  if (!shown) return null;
  return (
    <View ref={cardRef} collapsable={false}>
      <AreaSpotlightView spotlight={spotlight} expanded={expanded} onExpandedChange={setExpanded} hostName={hostName} desktop={desktop} isDark={isDark} loadingPlaces={loading} />
    </View>
  );
}

const st = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10 },
  title: { ...DISPLAY, fontSize: 18, lineHeight: 24, fontWeight: '800', flexShrink: 1 },
  teaser: { ...BODY, marginTop: 10, fontSize: 15, lineHeight: 22, fontWeight: '500' },
  highlights: { marginTop: 12, gap: 8 },
  highlightsDesk: { flexDirection: 'row', flexWrap: 'wrap' },
  hchip: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 34, paddingHorizontal: 11, paddingVertical: 5, borderRadius: 999, borderWidth: 1, maxWidth: '100%' },
  hchipText: { ...BODY, fontSize: 14, lineHeight: 19, fontWeight: '600', flexShrink: 1 },
  foot: { marginTop: 12, gap: 10 },
  footDesk: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' },
  attr: { ...BODY, fontSize: 14, lineHeight: 19, fontWeight: '500' },
  expand: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 14, borderRadius: 12, borderWidth: 1, overflow: 'hidden' },
  expandText: { ...BODY, fontSize: 15, fontWeight: '700' },
  body: { marginTop: 12, gap: 14 },
  writeup: { ...BODY, fontSize: 15, lineHeight: 23 },
  map: { borderRadius: 14, borderWidth: 1, overflow: 'hidden', backgroundColor: '#EEF1EA' },
  pin: { position: 'absolute' },
  legend: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'nowrap', overflow: 'hidden' },
  legendText: { ...BODY, flex: 1, minWidth: 0, fontSize: 14, lineHeight: 20, fontWeight: '600' },
  chipScroll: { flexGrow: 0, maxWidth: '100%' },
  chipRow: { flexDirection: 'row', flexWrap: 'nowrap', gap: 8, paddingVertical: 2 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 7, minHeight: TAP, paddingLeft: 6, paddingRight: 14, borderRadius: 999, borderWidth: 1.5, flexShrink: 0, overflow: 'hidden' },
  chipOn: { backgroundColor: '#111111', borderColor: '#111111' },
  chipOff: { backgroundColor: '#FFFFFF', borderColor: 'rgba(17,17,17,0.16)' },
  chipText: { ...BODY, fontSize: 15, fontWeight: '700' },
  group: { paddingBottom: 8 },
  groupHead: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
  groupTitle: { ...DISPLAY, fontSize: 14, fontWeight: '800' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 36, paddingVertical: 3, paddingLeft: 34 },
  rowName: { ...BODY, flex: 1, minWidth: 0, fontSize: 15, lineHeight: 20, fontWeight: '600' },
  empty: { ...BODY, fontSize: 14, lineHeight: 20, paddingLeft: 34, paddingVertical: 4 },
  time: { flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 0 },
  timeText: { ...BODY, fontSize: 14, fontWeight: '700' },
  citi: { marginTop: 6, borderRadius: 10, padding: 10, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  citiMain: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, flexGrow: 1, flexShrink: 1, flexBasis: 180, minWidth: 0 },
  citiIcon: { width: 26, height: 26, borderRadius: 13, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: 'rgba(17,17,17,0.10)', alignItems: 'center', justifyContent: 'center' },
  live: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  liveDot: { width: 8, height: 8, borderRadius: 4 },
  liveText: { ...BODY, fontSize: 14, fontWeight: '800' },
  citiStat: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: 'rgba(17,17,17,0.10)', borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3 },
  citiStatText: { ...BODY, fontSize: 14, fontWeight: '800', color: '#111111' },
  note: { borderRadius: 12, borderWidth: 1, paddingVertical: 12, paddingHorizontal: 14, gap: 6 },
  noteHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  avatar: { width: 30, height: 30, borderRadius: 15, backgroundColor: '#C62F28', alignItems: 'center', justifyContent: 'center' },
  avatarText: { ...DISPLAY, fontSize: 14, fontWeight: '800', color: '#FFFFFF' },
  noteLabel: { ...DISPLAY, fontSize: 14, fontWeight: '800', flexShrink: 1 },
  noteText: { ...BODY, fontSize: 15, lineHeight: 22 },
  dev: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 10, paddingHorizontal: 12, borderRadius: 12 },
  devText: { ...BODY, flex: 1, fontSize: 14, lineHeight: 20 },
  less: { alignSelf: 'center', minHeight: TAP, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16, borderRadius: 12, overflow: 'hidden' },
  lessText: { ...BODY, fontSize: 15, fontWeight: '700' },
});

export default AreaSpotlightCard;
