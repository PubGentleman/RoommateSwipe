/**
 * Location mini map (Designer 04-map-pins/MAP-PINS-SPEC.md, Dec 29 2026):
 * Mapbox Rhome Streets @2x raster tiles (OSM fallback), 40x50 coral π hero pin always on top,
 * 28x28 round category mini pins (16px pixel-snapped #111111 SVG glyphs), "Name · N min walk"
 * labels with 2px white halo and right/left collision flip, priority/zoom collision tiers,
 * default zoom = computed zoom + 1 (capped at 17; z14 -> z15), and no CSS tile filter.
 * Transit and POI chip list under the map is preserved verbatim.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Image, Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Feather, MaterialCommunityIcons } from '@expo/vector-icons';
import { apartmentDetailD3 } from './apartmentDetailD3';
import { BatchIcon } from './BatchIcons';
import { BODY, MtaBullets } from './BatchPrimitives';
import { stationLabel, stationName, type GeoPoint, type SpotlightStation } from '../../utils/areaSpotlight';
import type { CitiBikeDock } from '../../services/citiBikeService';
import { fetchMiniMapPlaces, fetchSupplementalDogParks, loadMiniMapBusStops } from '../../services/locationMiniMapService';
import { hasAreaSpotlightTarget, openAreaSpotlight, subscribeAreaSpotlightTargets } from '../../utils/areaSpotlightFocus';
import { useAuth } from '../../contexts/AuthContext';
import { observeMiniMapWidth } from '../../utils/observeMiniMapWidth';
import { checkMapboxTile, isMapboxTileUrl, mapboxTileUrl, osmTileUrl, useTileProvider } from '../../utils/mapTiles';
import { miniMapWebTileFilter } from '../../constants/mapTileStyle';
import { placeCategoryToGlyph, WALK_TIME_COLOR, type MapPinGlyphKey } from '../../constants/mapPinSpec';
import { runMapPinCollision, type CollisionPinInput, type PlacedPinResult } from '../../utils/mapPinCollision';
import { RhomePinSvg } from '../maps/RhomePinSvg';
import { PinInfoCard } from '../maps/PinInfoCard';
import { formatPinAccessibleLabel, type PinCardPoi } from '../../utils/pinInfoCard';
import {
  CATEGORY_COLOR, MINIMAP_CATEGORIES, selectMiniMapPlacePins, PLACES_LOAD_ERROR, fitZoom, mergeDogParks, nearbyBusRoutes, tilesForView, toViewPx, visiblePlaceCategories,
  type MiniMapCategory, type RawMiniMapPlace, type NearbyBusRoute, type PlaceCategory, type PlacesByCategory,
} from '../../utils/locationMiniMap';

const BUS = '#245A91';
const BIKE = '#007A87';
const TAP_SIZE = 44;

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

type Pin =
  | { kind: 'subway'; key: string; lat: number; lng: number; lines: string[]; name: string; walkMin: number; glyph: MapPinGlyphKey; tid: string }
  | { kind: 'bus'; key: string; lat: number; lng: number; route: string; name: string; walkMin: number; glyph: MapPinGlyphKey; tid: string }
  | { kind: 'bike'; key: string; lat: number; lng: number; name: string; walkMin: number; glyph: MapPinGlyphKey; tid: string }
  | { kind: 'place'; key: string; lat: number; lng: number; category: PlaceCategory; name: string; walkMin: number; glyph: MapPinGlyphKey; tid: string };

const WEB_HALO_STYLE =
  Platform.OS === 'web'
    ? ({
        textShadow:
          '2px 0 0 #FFFFFF, -2px 0 0 #FFFFFF, 0 2px 0 #FFFFFF, 0 -2px 0 #FFFFFF, 1.5px 1.5px 0 #FFFFFF, -1.5px 1.5px 0 #FFFFFF, 1.5px -1.5px 0 #FFFFFF, -1.5px -1.5px 0 #FFFFFF',
      } as any)
    : {
        textShadowColor: '#FFFFFF',
        textShadowOffset: { width: 0, height: 0 },
        textShadowRadius: 3,
      };

function HaloPinLabel({ placed }: { placed: PlacedPinResult }) {
  if (!placed.label) return null;
  const { x, y, w, side } = placed.label;
  return (
    <View
      pointerEvents="none"
      testID="minimap-pin-label"
      style={[
        st.pinLabelWrap,
        {
          left: x,
          top: y,
          maxWidth: w + 8,
          alignItems: side === 'left' ? 'flex-end' : 'flex-start',
          zIndex: placed.selected ? 90 : 30,
        },
      ]}
    >
      <Text
        numberOfLines={1}
        style={[st.pinLabelName, { color: placed.labelColor }, WEB_HALO_STYLE]}
      >
        {placed.name}
        {placed.walkTail ? (
          <Text style={[st.pinLabelWalk, WEB_HALO_STYLE]}>{placed.walkTail}</Text>
        ) : null}
      </Text>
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
  useEffect(() => {
    if (Platform.OS !== 'web' || !mapRoot.current) return;
    return observeMiniMapWidth(mapRoot.current as unknown as HTMLElement, (w) => {
      setSize((prev) => (prev.w === w ? prev : { w, h: prev.h }));
    });
  }, []);
  const [canOpen, setCanOpen] = useState(hasAreaSpotlightTarget());
  const [selected, setSelected] = useState<string | null>(null);
  const pinBtnRefs = useRef<Record<string, any>>({});
  const lastSelectedRef = useRef<string | null>(null);
  const [anchorTick, setAnchorTick] = useState(0);
  useEffect(() => {
    if (Platform.OS !== 'web' || !selected || !desktop || typeof window === 'undefined') return;
    const bump = () => setAnchorTick((t) => t + 1);
    window.addEventListener('scroll', bump, true);
    window.addEventListener('resize', bump);
    return () => {
      window.removeEventListener('scroll', bump, true);
      window.removeEventListener('resize', bump);
    };
  }, [selected, desktop]);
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
  transitStations.forEach((s) => pins.push({
    kind: 'subway',
    key: 's' + s.name,
    lat: s.lat!,
    lng: s.lng!,
    lines: s.lines,
    name: stationName(s.name),
    walkMin: s.walkMin,
    glyph: 'subway',
    tid: 'minimap-pin-subway',
  }));
  buses.forEach((b) => pins.push({
    kind: 'bus',
    key: 'b' + b.route,
    lat: b.lat,
    lng: b.lng,
    route: b.route,
    name: b.route + ' bus stop',
    walkMin: b.walkMin,
    glyph: 'bus',
    tid: 'minimap-pin-bus',
  }));
  if (dock) pins.push({
    kind: 'bike',
    key: 'bike',
    lat: dock.lat,
    lng: dock.lng,
    name: (dock.name && dock.name.trim()) ? dock.name.trim() : 'Citi Bike',
    walkMin: dock.walkMin,
    glyph: 'citibike',
    tid: 'minimap-pin-bike',
  });
  if (places) {
    for (const k of visible) {
      selectMiniMapPlacePins(origin, places[k]).forEach((p) => pins.push({
        kind: 'place',
        key: k + ':' + p.name + ':' + p.lat + ',' + p.lng,
        lat: p.lat,
        lng: p.lng,
        category: k,
        name: p.name,
        walkMin: p.walkMin,
        glyph: placeCategoryToGlyph(k),
        tid: 'minimap-pin-' + k,
      }));
    }
  }

  const mapH = desktop ? 300 : 220;
  // Designer §8: default zoom = computed zoom + 1, capped at 17 (fallback 15.5 -> 16.5; z14 -> z15).
  const view = size.w > 0 ? (() => {
    const pts = pins.filter((p) => p.kind !== 'place').map((p) => ({ lat: p.lat, lng: p.lng }));
    const baseZoom = pts.length ? fitZoom(origin, pts, size.w, mapH, { top: 30, bottom: 26, side: mobile ? 44 : 70 }) : 15.5;
    const zoom = Math.min(17, baseZoom + 1);
    return { zoom, center: origin, width: size.w, height: mapH };
  })() : null;

  const tileProvider = useTileProvider();
  const tiles = view ? tilesForView(view, tileProvider === 'mapbox' ? mapboxTileUrl : osmTileUrl) : [];
  const open = () => { openAreaSpotlight(); };

  const closest = places ? visible.map((k) => places[k][0]).filter(Boolean) : [];
  const catLabel = (k: PlaceCategory) => MINIMAP_CATEGORIES.find((c) => c.key === k)!.label;

  const pinByKey = useMemo(() => {
    const m = new Map<string, Pin>();
    pins.forEach((p) => m.set(p.key, p));
    return m;
  }, [pins]);

  // Designer §5 collision & label placement (hero 40x50 is reserved first and always on top).
  const placedPins: PlacedPinResult[] = useMemo(() => {
    if (!view) return [];
    const inputs: CollisionPinInput[] = pins.map((p) => {
      const q = toViewPx(p, view);
      return {
        id: p.key,
        glyph: p.glyph,
        x: Math.round(q.x),
        y: Math.round(q.y),
        name: p.name,
        walkMin: p.walkMin,
        selected: selected === p.key,
      };
    });
    const heroBox = { x: Math.round(view.width / 2 - 20), y: Math.round(view.height / 2 - 50), w: 40, h: 50 };
    return runMapPinCollision({
      pins: inputs,
      zoom: view.zoom,
      width: view.width,
      height: view.height,
      reservedBoxes: [heroBox],
    });
  }, [view, pins, selected]);

  const selectedPlaced = selected ? placedPins.find((x) => x.id === selected) ?? null : null;
  const selectedRawPin = selected ? pinByKey.get(selected) ?? null : null;
  const selectedPinCardPoi: PinCardPoi | null = selectedRawPin
    ? {
        id: selectedRawPin.key,
        name: selectedRawPin.name,
        glyph: selectedRawPin.glyph,
        lat: selectedRawPin.lat,
        lng: selectedRawPin.lng,
        walkMin: selectedRawPin.walkMin,
        lines:
          selectedRawPin.kind === 'subway'
            ? selectedRawPin.lines
            : selectedRawPin.kind === 'bus'
              ? [selectedRawPin.route]
              : undefined,
        listingId,
      }
    : null;

  let popoverAnchor: { x: number; y: number } | null = null;
  let heroViewportRect: { x: number; y: number; w: number; h: number } | null = null;
  if (Platform.OS === 'web' && desktop && selectedPlaced && mapRoot.current && view) {
    void anchorTick;
    try {
      const rect = (mapRoot.current as unknown as HTMLElement).getBoundingClientRect();
      popoverAnchor = { x: rect.left + selectedPlaced.x, y: rect.top + selectedPlaced.y };
      heroViewportRect = { x: rect.left + view.width / 2 - 20, y: rect.top + view.height / 2 - 50, w: 40, h: 50 };
    } catch { /* ignore */ }
  }

  // PIN-CARD-SPEC.md §5: Mini map stays locked; on mobile web, scroll the page so the whole mini map stays above the sheet.
  const handleMiniMapSheetHeight = (sheetH: number) => {
    if (Platform.OS !== 'web' || desktop || !mapRoot.current || typeof window === 'undefined') return;
    try {
      const rect = (mapRoot.current as unknown as HTMLElement).getBoundingClientRect();
      const targetBottom = window.innerHeight - sheetH - 16;
      if (rect.bottom > targetBottom) {
        const delta = Math.ceil(rect.bottom - targetBottom);
        const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
        window.scrollBy({ top: delta, behavior: reduce ? 'auto' : 'smooth' });
      }
    } catch { /* ignore */ }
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
        onPress={selected ? () => setSelected(null) : (canOpen ? open : undefined)}
        disabled={!selected && !canOpen}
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
        <View
          style={[StyleSheet.absoluteFill, miniMapWebTileFilter && Platform.OS === 'web' ? ({ filter: miniMapWebTileFilter } as any) : null]}
          pointerEvents="none"
        >
          {tiles.map((t) => (
            <Image
              key={tileProvider + t.key + t.url.slice(-12)}
              source={{ uri: t.url }}
              onError={() => { if (isMapboxTileUrl(t.url)) checkMapboxTile(t.url); }}
              style={{ position: 'absolute', left: t.left, top: t.top, width: t.size + 0.5, height: t.size + 0.5 }}
              fadeDuration={0}
              accessibilityIgnoresInvertColors
            />
          ))}
        </View>
        {placedPins.map((placed) => {
          const src = pinByKey.get(placed.id);
          return (
            <Pressable
              key={placed.id}
              ref={(node: any) => { if (node) pinBtnRefs.current[placed.id] = node; }}
              onPress={(e: any) => {
                e?.stopPropagation?.();
                lastSelectedRef.current = placed.id;
                setSelected((s) => (s === placed.id ? null : placed.id));
              }}
              accessibilityRole="button"
              accessibilityLabel={src ? formatPinAccessibleLabel({ id: src.key, name: src.name, glyph: src.glyph, lat: src.lat, lng: src.lng, walkMin: src.walkMin, lines: src.kind === 'subway' ? src.lines : src.kind === 'bus' ? [src.route] : undefined }) : (placed.name + placed.walkTail)}
              accessibilityHint="Shows place details"
              accessibilityState={{ expanded: placed.selected }}
              {...(Platform.OS === 'web' ? ({ 'data-pin-card-trigger': 'true', 'aria-haspopup': 'dialog', 'aria-expanded': placed.selected } as any) : {})}
              style={[
                st.pinButton,
                {
                  left: placed.x - TAP_SIZE / 2,
                  top: placed.y - TAP_SIZE / 2,
                  width: TAP_SIZE,
                  height: TAP_SIZE,
                  zIndex: placed.selected ? 80 : 20 - placed.priority,
                },
              ]}
              testID={src?.tid}
            >
              <RhomePinSvg glyph={placed.glyph} selected={placed.selected} />
            </Pressable>
          );
        })}
        {placedPins.map((placed) => (
          placed.label ? <HaloPinLabel key={'lbl-' + placed.id} placed={placed} /> : null
        ))}
        {view ? (
          <View pointerEvents="none" style={[st.anchor, { left: Math.round(view.width / 2), top: Math.round(view.height / 2), zIndex: 100 }]}>
            <View style={{ position: 'absolute', bottom: 0 }}>
              <RhomePinSvg glyph="hero-pi" testID="minimap-home-pin" />
            </View>
          </View>
        ) : null}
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
      <PinInfoCard
        poi={selectedPinCardPoi}
        map="mini"
        desktop={!!desktop}
        anchor={popoverAnchor}
        heroRect={heroViewportRect}
        onSheetHeight={handleMiniMapSheetHeight}
        onClose={() => setSelected(null)}
        onRestoreFocus={() => {
          const id = lastSelectedRef.current;
          if (id && Platform.OS === 'web') {
            try { pinBtnRefs.current[id]?.focus?.({ preventScroll: true }); } catch { /* ignore */ }
          }
        }}
      />
    </View>
  );
}

const st = StyleSheet.create({
  wrap: { marginTop: 12 },
  map: { borderRadius: 12, borderWidth: 1, overflow: 'hidden', backgroundColor: '#F2F3F5', position: 'relative' },
  anchor: { position: 'absolute', width: 0, height: 0, alignItems: 'center', justifyContent: 'center', overflow: 'visible' },
  pinButton: { position: 'absolute', alignItems: 'center', justifyContent: 'center', overflow: 'visible' },
  pinLabelWrap: { position: 'absolute', height: 20, justifyContent: 'center' },
  pinLabelName: { ...BODY, fontSize: 14, lineHeight: 18, fontWeight: '600' },
  pinLabelWalk: { ...BODY, fontSize: 14, lineHeight: 18, fontWeight: '400', color: WALK_TIME_COLOR },
  loading: { position: 'absolute', right: 8, top: 8, width: 26, height: 26, borderRadius: 13, backgroundColor: 'rgba(255,255,255,0.9)', alignItems: 'center', justifyContent: 'center', zIndex: 110 },
  attr: { ...BODY, fontSize: 10, lineHeight: 14, color: '#596068', textAlign: 'right', marginTop: 3 },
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
