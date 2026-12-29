/**
 * Location mini map (Option A, approved by Errol Dec 29 2026; final layout per Errol's later notes the same morning):
 * a small OpenStreetMap centered on the listing with a coral home pin, transit pins, and many small icon pins for
 * restaurants, cafes, bars, groceries, laundromats and parks (plus dog parks and veterinarians for pet owners).
 * Pins carry no labels; tapping one shows "Name · X min". Under the map: the transit rows, then one compact line with
 * the single closest place per category. Nothing above the map. Tapping the map opens Area Spotlight.
 * Shared by mobile web, desktop web, native iOS and native Android. No Google Maps, no API keys.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Image, Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path, Text as SvgText } from 'react-native-svg';
import { Feather, MaterialCommunityIcons } from '@expo/vector-icons';
import { apartmentDetailD3 } from './apartmentDetailD3';
import { BatchIcon } from './BatchIcons';
import { BODY, MtaBullets, mtaColors } from './BatchPrimitives';
import { stationLabel, stationName, type GeoPoint, type SpotlightStation } from '../../utils/areaSpotlight';
import type { CitiBikeDock } from '../../services/citiBikeService';
import { fetchMiniMapPlaces, fetchSupplementalDogParks, loadMiniMapBusStops } from '../../services/locationMiniMapService';
import { hasAreaSpotlightTarget, openAreaSpotlight, subscribeAreaSpotlightTargets } from '../../utils/areaSpotlightFocus';
import { useAuth } from '../../contexts/AuthContext';
import { observeMiniMapWidth } from '../../utils/observeMiniMapWidth';
import { MAP_TILE_STYLE } from '../../constants/mapTileStyle';
import { checkMapboxTile, isMapboxTileUrl, mapboxTileUrl, osmTileUrl, useTileProvider } from '../../utils/mapTiles';
import {
  CATEGORY_COLOR, MINIMAP_CATEGORIES, selectMiniMapPlacePins, PLACES_LOAD_ERROR, fitZoom, mergeDogParks, separatePins, nearbyBusRoutes, tilesForView, toViewPx, visiblePlaceCategories,
  type LayoutPin, type MiniMapCategory, type RawMiniMapPlace, type NearbyBusRoute, type PlaceCategory, type PlacesByCategory,
} from '../../utils/locationMiniMap';

const BUS = '#245A91';
const BIKE = '#007A87';
const PIN = 16;

export function CategoryIcon({ category, size = 14, color }: { category: MiniMapCategory; size?: number; color: string }) {
  switch (category) {
    case 'transit': return <BatchIcon name="transit" size={size} color={color} strokeWidth={2.2} />;
    case 'restaurants': return <MaterialCommunityIcons name="silverware-fork-knife" size={size} color={color} />;
    case 'cafes': return <Feather name="coffee" size={size} color={color} />;
    case 'bars': return <MaterialCommunityIcons name="glass-cocktail" size={size} color={color} />;
    case 'groceries': return <Feather name="shopping-cart" size={size} color={color} />;
    case 'laundry': return <MaterialCommunityIcons name="washing-machine" size={size} color={color} />;
    case 'parks': return <MaterialCommunityIcons name="tree" size={size} color={color} />;
    case 'dogparks': return <MaterialCommunityIcons name="paw" size={size} color={color} />;
    case 'vets': return <MaterialCommunityIcons name="stethoscope" size={size} color={color} />;
  }
}

function HomePin({ mobile }: { mobile: boolean }) {
  const w = mobile ? 31 : 36, h = mobile ? 39 : 45;
  return (
    <View style={{ width: w, height: h }} pointerEvents="none" testID="minimap-home-pin">
      <Svg width={w} height={h} viewBox="0 0 36 45">
        <Path d="M18 44C18 44 34 27.5 34 17.5 34 8.4 26.8 1.5 18 1.5S2 8.4 2 17.5C2 27.5 18 44 18 44Z" fill="#FF5A4A" stroke="#FFFFFF" strokeWidth={2.5} />
        <SvgText x={18} y={24} textAnchor="middle" fontSize={17} fontWeight="700" fill="#111111">π</SvgText>
      </Svg>
    </View>
  );
}

type Pin =
  | { kind: 'subway'; key: string; lat: number; lng: number; lines: string[]; label: string }
  | { kind: 'bus'; key: string; lat: number; lng: number; route: string; label: string }
  | { kind: 'bike'; key: string; lat: number; lng: number; label: string }
  | { kind: 'place'; key: string; lat: number; lng: number; category: PlaceCategory; label: string };

function MapLabel({ text, x, y, width, height }: { text: string; x: number; y: number; width: number; height: number }) {
  const maxWidth = Math.min(220, width - 8);
  const [measured, setMeasured] = useState(0);
  const w = measured || Math.min(maxWidth, text.length * 6.5 + 16);
  const left = Math.max(4, Math.min(width - w - 4, x - w / 2));
  return (
    <View pointerEvents="none" testID="minimap-label" onLayout={(e) => setMeasured(Math.ceil(e.nativeEvent.layout.width))}
      style={[st.label, { position: 'absolute', left, maxWidth, zIndex: 10 }, y < 42 ? { top: y + 12 } : { bottom: height - y + 12 }]}>
      <Text style={st.labelText} numberOfLines={1}>{text}</Text>
    </View>
  );
}

export interface LocationMiniMapProps {
  listingId?: string | null;
  origin: GeoPoint;
  stations: SpotlightStation[];
  dock: CitiBikeDock | null;
  desktop?: boolean;
  isDark?: boolean;
}

export function LocationMiniMap({ listingId, origin, stations, dock, desktop, isDark }: LocationMiniMapProps) {
  const P = apartmentDetailD3(!!isDark);
  const mobile = !desktop;
  const { user } = useAuth();
  const visible = useMemo(() => visiblePlaceCategories(user as any), [user]);
  const [basePlaces, setPlaces] = useState<PlacesByCategory | null>(null);
  const wantDogParks = visible.includes('dogparks');
  const dogKey = (listingId ?? '') + ':' + origin.lat + ',' + origin.lng;
  const [dogExtra, setDogExtra] = useState<{ key: string; places: RawMiniMapPlace[] } | null>(null);
  useEffect(() => {
    if (!wantDogParks) return;
    let on = true;
    fetchSupplementalDogParks(listingId, { lat: origin.lat, lng: origin.lng })
      .then((extra) => { if (on && extra) setDogExtra({ key: dogKey, places: extra }); })
      .catch(() => {});
    return () => { on = false; };
  }, [wantDogParks, dogKey, listingId, origin.lat, origin.lng]);
  const places = useMemo(() => {
    if (!basePlaces || !wantDogParks || !dogExtra || dogExtra.key !== dogKey || !dogExtra.places.length) return basePlaces;
    return { ...basePlaces, dogparks: mergeDogParks({ lat: origin.lat, lng: origin.lng }, basePlaces.dogparks, dogExtra.places) };
  }, [basePlaces, wantDogParks, dogExtra, dogKey, origin.lat, origin.lng]);
  const [placesState, setPlacesState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [buses, setBuses] = useState<NearbyBusRoute[]>([]);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const mapRoot = useRef<View>(null);
  // The web map switches between a div and a button when Area Spotlight registers.
  // Measure the stable wrapper so that switch cannot leave the map without a size.
  useEffect(() => {
    if (Platform.OS !== 'web' || !mapRoot.current) return;
    return observeMiniMapWidth(mapRoot.current as unknown as HTMLElement, (w) => {
      setSize((prev) => (prev.w === w ? prev : { w, h: prev.h }));
    });
  }, []);
  const [canOpen, setCanOpen] = useState(hasAreaSpotlightTarget());
  const [selected, setSelected] = useState<string | null>(null);
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);
  useEffect(() => subscribeAreaSpotlightTargets(() => setCanOpen(hasAreaSpotlightTarget())), []);

  const loadPlaces = () => {
    setPlacesState('loading');
    fetchMiniMapPlaces(listingId, origin)
      .then((r) => {
        if (!alive.current) return;
        if (r.ok && r.places) { setPlaces(r.places); setPlacesState('ready'); }
        else setPlacesState('error');
      })
      .catch(() => { if (alive.current) setPlacesState('error'); });
  };
  useEffect(() => {
    setPlaces(null);
    setPlacesState('idle');
    setSelected(null);
  }, [listingId, origin.lat, origin.lng]);
  useEffect(() => {
    if (placesState === 'idle') loadPlaces();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [placesState]);

  useEffect(() => {
    let on = true;
    loadMiniMapBusStops().then((d) => { if (on) setBuses(nearbyBusRoutes(origin, d)); }).catch(() => {});
    return () => { on = false; };
  }, [origin.lat, origin.lng]);

  const transitStations = useMemo(() => stations.filter((s) => Number.isFinite(s.lat) && Number.isFinite(s.lng) && s.walkMin <= 15), [stations]);

  const pins: Pin[] = [];
  transitStations.forEach((s) => pins.push({ kind: 'subway', key: 's' + s.name, lat: s.lat!, lng: s.lng!, lines: s.lines, label: stationName(s.name) + ' · ' + s.walkMin + ' min' }));
  buses.forEach((b) => pins.push({ kind: 'bus', key: 'b' + b.route, lat: b.lat, lng: b.lng, route: b.route, label: b.route + ' bus · ' + b.walkMin + ' min' }));
  if (dock) pins.push({ kind: 'bike', key: 'bike', lat: dock.lat, lng: dock.lng, label: 'CitiBike · ' + dock.walkMin + ' min' });
  if (places) {
    for (const k of visible) {
      selectMiniMapPlacePins(origin, places[k]).forEach((p) => pins.push({ kind: 'place', key: k + ':' + p.name + ':' + p.lat + ',' + p.lng, lat: p.lat, lng: p.lng, category: k, label: p.name + ' · ' + p.walkMin + ' min' }));
    }
  }

  const mapH = desktop ? 300 : 220;
  const view = size.w > 0 ? (() => {
    const pts = pins.filter((p) => p.kind !== 'place').map((p) => ({ lat: p.lat, lng: p.lng }));
    const zoom = pts.length ? fitZoom(origin, pts, size.w, mapH, { top: 30, bottom: 26, side: mobile ? 44 : 70 }) : 15.5;
    return { zoom, center: origin, width: size.w, height: mapH };
  })() : null;
  // CTO-221: Mapbox light-v11 tiles when configured; OpenStreetMap tiles when no token or Mapbox returns 401/403/429.
  const tileProvider = useTileProvider();
  const tiles = view ? tilesForView(view, tileProvider === 'mapbox' ? mapboxTileUrl : osmTileUrl) : [];
  const open = () => { openAreaSpotlight(); };

  const closest = places ? visible.map((k) => places[k][0]).filter(Boolean) : [];
  const catLabel = (k: PlaceCategory) => MINIMAP_CATEGORIES.find((c) => c.key === k)!.label;

  const subwayLines = (p: Extract<Pin, { kind: 'subway' }>) => [...new Set(p.lines.filter(Boolean))];
  const pinSize = (p: Pin): { w: number; h: number } => {
    if (p.kind === 'subway') {
      const n = Math.max(1, Math.min(3, subwayLines(p).length));
      return { w: 18 * n, h: 18 };
    }
    return { w: PIN, h: PIN };
  };

  let layout: Record<string, { x: number; y: number }> = {};
  if (view) {
    const visiblePins = pins.flatMap((p): LayoutPin[] => {
      const q = toViewPx(p, view);
      if (q.x < -20 || q.y < -20 || q.x > view.width + 20 || q.y > view.height + 20) return [];
      return [{ key: p.key, x: q.x, y: q.y, ...pinSize(p) }];
    });
    const hw = mobile ? 31 : 36, hh = mobile ? 39 : 45;
    layout = separatePins(visiblePins, size.w, mapH, [{ x: size.w / 2 - hw / 2, y: mapH / 2 - hh, w: hw, h: hh }]);
  }
  const selectedPin = pins.find((p) => p.key === selected && layout[p.key]) ?? null;

  const round = (p: Pin, bg: string, children: React.ReactNode) => {
    const d = pinSize(p);
    return <View style={[st.transitPin, { backgroundColor: bg, width: d.w, height: d.h }, selected === p.key && st.poiPinSel]}>{children}</View>;
  };

  const renderPin = (p: Pin) => {
    if (!view || !layout[p.key]) return null;
    const q = layout[p.key];
    const d = pinSize(p);
    const isSel = selected === p.key;
    let body: React.ReactNode = null;
    let tid = '';
    if (p.kind === 'subway') {
      tid = 'minimap-pin-subway';
      const lines = subwayLines(p);
      body = lines.length ? (
        <View style={st.subwayAnchor}>
          {lines.slice(0, 3).map((l, i) => {
            const [bg, ink] = mtaColors(l);
            const more = i === 2 && lines.length > 3;
            return <View key={l} style={[st.subwayBullet, { backgroundColor: bg }, isSel && st.poiPinSel]}><Text style={[st.subwayText, { color: ink }]}>{more ? '+' : l}</Text></View>;
          })}
        </View>
      ) : round(p, '#595B5E', <BatchIcon name="transit" size={10} color="#FFFFFF" strokeWidth={2.4} />);
    } else if (p.kind === 'bus') {
      tid = 'minimap-pin-bus';
      body = round(p, BUS, <BatchIcon name="transit" size={10} color="#FFFFFF" strokeWidth={2.4} />);
    } else if (p.kind === 'bike') {
      tid = 'minimap-pin-bike';
      body = round(p, BIKE, <BatchIcon name="bike" size={10} color="#FFFFFF" strokeWidth={2.4} />);
    } else {
      tid = 'minimap-pin-' + p.category;
      body = (
        <View style={[st.poiPin, { backgroundColor: CATEGORY_COLOR[p.category] }, isSel && st.poiPinSel]}>
          <CategoryIcon category={p.category} size={10} color="#FFFFFF" />
        </View>
      );
    }
    return (
      <Pressable
        key={p.key}
        onPress={(e: any) => { e?.stopPropagation?.(); setSelected((s) => (s === p.key ? null : p.key)); }}
        accessibilityRole="button"
        accessibilityLabel={p.label}
        accessibilityState={{ expanded: isSel }}
        style={[st.pinButton, { left: q.x - d.w / 2, top: q.y - d.h / 2, width: d.w, height: d.h, zIndex: isSel ? 8 : p.kind === 'place' ? 3 : 4 }]}
        testID={tid}
      >
        <View pointerEvents="none">{body}</View>
      </Pressable>
    );
  };

  return (
    <View
      ref={mapRoot}
      style={st.wrap}
      testID="location-minimap"
      collapsable={false}
      onLayout={(e) => {
        const w = Math.round(e.nativeEvent.layout.width);
        if (w > 0) setSize((prev) => (prev.w === w ? prev : { w, h: prev.h }));
      }}
    >
      <Pressable
        onPress={canOpen ? open : undefined}
        disabled={!canOpen}
        accessibilityRole={canOpen ? 'button' : undefined}
        accessibilityLabel={canOpen ? 'Open Area Spotlight' : 'Map of nearby places'}
        style={[st.map, { height: mapH, borderColor: P.border }]}
        onLayout={(e) => {
          const w = Math.round(e.nativeEvent.layout.width);
          const h = Math.round(e.nativeEvent.layout.height);
          if (w > 0) setSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
        }}
        testID="minimap-map"
      >
        <View style={[StyleSheet.absoluteFill, Platform.OS === 'web' ? (MAP_TILE_STYLE.miniMapWebTileFilter ? { filter: MAP_TILE_STYLE.miniMapWebTileFilter } : {}) as any : null]} pointerEvents="none">
          {tiles.map((t) => (
            <Image key={tileProvider + t.key + t.url.slice(-12)} source={{ uri: t.url }} onError={() => { if (isMapboxTileUrl(t.url)) checkMapboxTile(t.url); }} style={{ position: 'absolute', left: t.left, top: t.top, width: t.size + 0.5, height: t.size + 0.5 }} fadeDuration={0} accessibilityIgnoresInvertColors />
          ))}
        </View>
        {view ? pins.map(renderPin) : null}
        {view ? (
          <View pointerEvents="none" style={[st.anchor, { left: view.width / 2, top: view.height / 2, zIndex: 6 }]}>
            <View style={{ position: 'absolute', bottom: 0 }}><HomePin mobile={mobile} /></View>
          </View>
        ) : null}
        {selectedPin && layout[selectedPin.key] ? <MapLabel key={selectedPin.key} text={selectedPin.label} x={layout[selectedPin.key].x} y={layout[selectedPin.key].y} width={size.w} height={mapH} /> : null}
        {placesState === 'loading' ? (
          <View style={st.loading} pointerEvents="none"><ActivityIndicator size="small" color="#111111" /></View>
        ) : null}
      </Pressable>
      <View style={{ flexDirection: 'row', justifyContent: 'flex-end', flexWrap: 'wrap' }} testID="minimap-attribution">
        {tileProvider === 'mapbox' ? (
          <Text style={st.attr} onPress={() => { Linking.openURL('https://www.mapbox.com/about/maps/').catch(() => {}); }} accessibilityRole="link">© Mapbox </Text>
        ) : null}
        <Text style={st.attr} onPress={() => { Linking.openURL('https://www.openstreetmap.org/copyright').catch(() => {}); }} accessibilityRole="link">© OpenStreetMap contributors</Text>
        {tileProvider === 'mapbox' ? (
          <Text style={st.attr} onPress={() => { Linking.openURL('https://www.mapbox.com/map-feedback/').catch(() => {}); }} accessibilityRole="link"> Improve this map</Text>
        ) : null}
      </View>

      <View style={st.chips} testID="minimap-transit-chips">
        {stations.map((s) => (
          <View key={s.name} style={[st.chip, { backgroundColor: P.chip }]} testID="transit-stop-row">
            {s.lines.length ? <MtaBullets lines={s.lines} max={desktop ? 5 : 3} /> : <BatchIcon name="transit" size={18} color={P.ink} />}
            <Text style={[st.chipText, { color: P.ink }]} numberOfLines={1}>{stationLabel(s.name, [])} <Text style={[st.time, { color: P.muted }]}>· {s.walkMin} min{desktop ? ' walk' : ''}</Text></Text>
          </View>
        ))}
        {buses.map((b) => (
          <View key={'bus' + b.route} style={[st.chip, { backgroundColor: P.chip }]} testID="minimap-bus-chip">
            <View style={st.busBadge}><Text style={st.busBadgeText}>{b.route}</Text></View>
            <Text style={[st.chipText, { color: P.ink }]}>Bus stop <Text style={[st.time, { color: P.muted }]}>· {b.walkMin} min</Text></Text>
          </View>
        ))}
        {dock ? (
          <View style={[st.chip, { backgroundColor: P.chip }]} testID="location-citibike">
            <View style={st.bikeBadge}><BatchIcon name="bike" size={12} color="#075E65" strokeWidth={2.2} /></View>
            <Text style={[st.chipText, { color: P.ink }]}>CitiBike <Text style={[st.time, { color: P.muted }]}>· {dock.time.label}</Text></Text>
          </View>
        ) : null}
      </View>

      {placesState === 'error' ? (
        <Pressable onPress={loadPlaces} accessibilityRole="button" accessibilityLabel={PLACES_LOAD_ERROR + '. Tap to retry'} testID="minimap-places-error">
          <Text style={[st.msg, { color: P.muted }]}>{PLACES_LOAD_ERROR}</Text>
        </Pressable>
      ) : closest.length ? (
        <View style={st.closest} testID="minimap-closest-line" accessibilityLabel={'Closest places: ' + closest.map((p) => catLabel(p.category) + ' ' + p.name + ' ' + p.walkMin + ' min').join(', ')}>
          {closest.map((p, i) => (
            <View key={p.category} style={st.closestItem} testID={'minimap-closest-' + p.category}>
              {i > 0 ? <Text style={[st.closestSep, { color: P.muted }]}>·</Text> : null}
              <CategoryIcon category={p.category} size={13} color={CATEGORY_COLOR[p.category]} />
              <Text style={[st.closestText, { color: P.ink }]}>{p.name} <Text style={[st.time, { color: P.muted }]}>· {p.walkMin} min</Text></Text>
            </View>
          ))}
        </View>
      ) : null}

      <View style={st.foot}>
        <View style={st.legend}>
          <View style={st.legendItem}><View style={[st.legendDot, { backgroundColor: '#FF5A4A' }]} /><Text style={[st.legendText, { color: P.muted }]}>This apartment</Text></View>
          <Text style={[st.legendText, { color: P.muted }]}>Subway ≤ 15 min</Text>
          <View style={st.legendItem}><View style={[st.legendDot, { backgroundColor: BUS }]} /><Text style={[st.legendText, { color: P.muted }]}>Bus ≤ 5 min</Text></View>
          {dock ? <View style={st.legendItem}><View style={[st.legendDot, { backgroundColor: BIKE }]} /><Text style={[st.legendText, { color: P.muted }]}>Citi Bike</Text></View> : null}
        </View>
        {canOpen ? (
          <Pressable onPress={open} accessibilityRole="button" accessibilityLabel="Open Area Spotlight" style={[st.expand, mobile && st.expandMobile]} testID="minimap-open-spotlight">
            <Feather name="maximize" size={14} color="#B83229" />
            <Text style={st.expandText}>Open Area Spotlight</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  wrap: { marginTop: 12 },
  map: { borderRadius: 12, borderWidth: 1, overflow: 'hidden', backgroundColor: '#F3F1EB', position: 'relative' },
  anchor: { position: 'absolute', width: 0, height: 0, alignItems: 'center', justifyContent: 'center', overflow: 'visible' },
  pinButton: { position: 'absolute', alignItems: 'center', justifyContent: 'center', overflow: 'visible' },
  subwayAnchor: { flexDirection: 'row', alignItems: 'center' },
  subwayBullet: { width: 18, height: 18, borderRadius: 9, borderWidth: 1.5, borderColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  subwayText: { ...BODY, fontSize: 9, lineHeight: 11, fontWeight: '800' },
  transitPin: { borderRadius: 999, borderWidth: 1.5, borderColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  poiPin: { width: PIN, height: PIN, borderRadius: 5, borderWidth: 1.5, borderColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  poiPinSel: { borderColor: '#111111' },
  label: { backgroundColor: 'rgba(255,255,255,0.97)', borderWidth: 1, borderColor: 'rgba(17,17,17,0.12)', borderRadius: 6, paddingHorizontal: 6, paddingVertical: 3, maxWidth: 200, shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 3, shadowOffset: { width: 0, height: 1 } },
  labelText: { ...BODY, fontSize: 11, lineHeight: 14, fontWeight: '700', color: '#111111' },
  loading: { position: 'absolute', top: 8, right: 8, backgroundColor: 'rgba(255,255,255,0.9)', borderRadius: 999, padding: 6 },
  attr: { ...BODY, alignSelf: 'flex-end', fontSize: 9, lineHeight: 12, color: '#4A4F55', paddingTop: 4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 32, paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999, maxWidth: '100%' },
  chipText: { ...BODY, fontSize: 12, lineHeight: 16, fontWeight: '600', flexShrink: 1 },
  time: { fontWeight: '500' },
  busBadge: { backgroundColor: BUS, borderRadius: 5, paddingHorizontal: 5, paddingVertical: 1 },
  busBadgeText: { ...BODY, color: '#FFFFFF', fontSize: 10, lineHeight: 15, fontWeight: '800' },
  bikeBadge: { width: 20, height: 20, borderRadius: 10, backgroundColor: '#E8F6F5', alignItems: 'center', justifyContent: 'center' },
  closest: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 6, rowGap: 4, marginTop: 10 },
  closestItem: { flexDirection: 'row', alignItems: 'center', gap: 4, maxWidth: '100%' },
  closestSep: { ...BODY, fontSize: 12, marginRight: 2 },
  closestText: { ...BODY, fontSize: 12, lineHeight: 16, fontWeight: '600', flexShrink: 1 },
  msg: { ...BODY, fontSize: 13, lineHeight: 18, paddingVertical: 6 },
  foot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  legend: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10, flexShrink: 1 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  legendDot: { width: 7, height: 7, borderRadius: 4 },
  legendText: { ...BODY, fontSize: 11, lineHeight: 14 },
  expand: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, backgroundColor: '#FFF0EE', borderRadius: 999, paddingHorizontal: 11, paddingVertical: 7 },
  expandMobile: { width: '100%', borderRadius: 10, minHeight: 40 },
  expandText: { ...BODY, fontSize: 12, fontWeight: '700', color: '#B83229' },
});

export default LocationMiniMap;
