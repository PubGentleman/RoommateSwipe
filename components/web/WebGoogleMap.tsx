import React, { useEffect, useRef, useState } from 'react';
import { Platform, View, Text, Pressable, StyleProp, ViewStyle } from 'react-native';

import { palette } from '../../constants/tokens';
import { MAP_PIN_SVGS, WALK_TIME_COLOR, type MapPinGlyphKey } from '../../constants/mapPinSpec';
import { runMapPinCollision, type RectBox } from '../../utils/mapPinCollision';
import { formatPinAccessibleLabel, type PinCardPoi } from '../../utils/pinInfoCard';
import {
  MAPBOX_ATTRIBUTION_HTML, OSM_ATTRIBUTION_HTML, OSM_TILE_URL, checkMapboxTile, currentTileProvider, mapboxTileTemplate, probeMapbox, subscribeTileProvider,
} from '../../utils/mapTiles';

declare global {
  interface Window {
    google?: any;
    __rhomeGmapsPromise?: Promise<any>;
  }
}

let warnedMissingMapsKey = false;

export type MapPin = {
  id: string;
  lat: number;
  lng: number;
  label?: string;
  onPress?: () => void;
  /** Selected / focused listing pin — drawn in coral with #111 ink, 2px #111 border, 3px white ring, scale 1.08. */
  focused?: boolean;
  selected?: boolean;
  /** Visited listing pin — drawn in #F2F3F5 with #5F6368 ink and check glyph. */
  visited?: boolean;
  /** Text for the focused pin's popup (e.g. title · price). */
  popup?: string;
};

export type PlacesPoiPin = {
  id: string;
  lat: number;
  lng: number;
  glyph: MapPinGlyphKey;
  name: string;
  walkMin?: number | null;
  lines?: string[];
  listingId?: string | null;
};

type Props = {
  center?: { lat: number; lng: number };
  zoom?: number;
  pins?: MapPin[];
  /** Optional nearby POI pins for the currently selected listing; shown only at zoom >= 15. */
  selectedPois?: PlacesPoiPin[];
  style?: StyleProp<ViewStyle>;
  /** Frame all pins when no center is given. */
  fitPins?: boolean;
  /** Mobile viewport fit padding (top 64, sides 24, bottom 136 with preview card else 64). */
  isMobile?: boolean;
  hasPreviewCard?: boolean;
};

const DEFAULT_CENTER = { lat: 40.7128, lng: -74.006 };

function loadMaps(apiKey: string): Promise<any> {
  if (typeof window === 'undefined') return Promise.reject(new Error('no window'));
  if (window.google?.maps) return Promise.resolve(window.google);
  if (window.__rhomeGmapsPromise) return window.__rhomeGmapsPromise;
  window.__rhomeGmapsPromise = new Promise((resolve, reject) => {
    const existing = document.getElementById('rhome-gmaps-script') as HTMLScriptElement | null;
    if (existing) {
      existing.addEventListener('load', () => resolve(window.google));
      existing.addEventListener('error', () => reject(new Error('gmaps load failed')));
      return;
    }
    const s = document.createElement('script');
    s.id = 'rhome-gmaps-script';
    s.async = true;
    s.defer = true;
    s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&libraries=marker`;
    s.onload = () => resolve(window.google);
    s.onerror = () => reject(new Error('gmaps load failed'));
    document.head.appendChild(s);
  });
  return window.__rhomeGmapsPromise;
}

const LEAFLET_JS = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
const LEAFLET_CSS = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';

function loadLeaflet(): Promise<any> {
  const w = window as any;
  if (w.L) return Promise.resolve(w.L);
  if (w.__rhomeLeafletPromise) return w.__rhomeLeafletPromise;
  w.__rhomeLeafletPromise = new Promise((resolve, reject) => {
    if (!document.getElementById('rhome-leaflet-css')) {
      const l = document.createElement('link');
      l.id = 'rhome-leaflet-css';
      l.rel = 'stylesheet';
      l.href = LEAFLET_CSS;
      document.head.appendChild(l);
    }
    const s = document.createElement('script');
    s.src = LEAFLET_JS;
    s.async = true;
    s.onload = () => resolve((window as any).L);
    s.onerror = () => reject(new Error('leaflet load failed'));
    document.head.appendChild(s);
  });
  return w.__rhomeLeafletPromise;
}

const escapeHtml = (v: string) => String(v ?? '').replace(/[<>&"]/g, '');

/**
 * Designer 02-places-search & 04-map-pins price pin HTML (Leaflet divIcon):
 * - Default: white pill #FFFFFF, #111111 Inter 14px 700, height 32, min-width 48, padding 0 10, radius 999,
 *   border 1px rgba(17,17,17,0.14), shadow 0 1px 2px rgba(17,17,17,.12), 0 4px 10px rgba(17,17,17,.14).
 * - Selected/focused: coral #FF5A4A pill, #111111 14px 700, border 2px #111111, ring 0 0 0 3px #FFFFFF, scale 1.08.
 * - Visited: #F2F3F5 fill, #5F6368 text, check glyph, border 1px rgba(17,17,17,0.18).
 */
export function osmPinHtml(
  pin: { label?: string; focused?: boolean; selected?: boolean; visited?: boolean; popup?: string },
  coral: string = palette.coral,
): string {
  const safe = escapeHtml(pin.label ?? '');
  const isSel = !!(pin.focused || pin.selected);
  if (isSel) {
    return (
      '<div class="rhome-osm-pin-focused rhome-osm-pin-selected" data-focused="true" data-selected="true"' + (pin.popup ? ' data-popup="' + escapeHtml(pin.popup) + '"' : '') + ' style="' +
      'display:inline-flex;align-items:center;justify-content:center;min-width:48px;height:32px;padding:0 10px;' +
      'border-radius:999px;background:' + coral + ';color:#111111;font:700 14px/1 Inter,system-ui,sans-serif;' +
      'border:2px solid #111111;box-shadow:0 0 0 3px #FFFFFF,0 2px 8px rgba(17,17,17,.22);' +
      'transform:scale(1.08);white-space:nowrap;cursor:pointer;box-sizing:border-box">' +
      safe +
      '</div>'
    );
  }
  if (pin.visited) {
    return (
      '<div class="rhome-osm-pin-visited" data-visited="true" style="' +
      'display:inline-flex;align-items:center;justify-content:center;gap:4px;min-width:48px;height:32px;padding:0 10px;' +
      'border-radius:999px;background:#F2F3F5;color:#5F6368;font:700 14px/1 Inter,system-ui,sans-serif;' +
      'border:1px solid rgba(17,17,17,0.18);box-shadow:0 1px 2px rgba(17,17,17,.10);' +
      'white-space:nowrap;cursor:pointer;box-sizing:border-box">' +
      '<span aria-hidden="true" style="font-size:12px">&#10003;</span>' + safe +
      '</div>'
    );
  }
  return (
    '<div class="rhome-osm-pin-default" style="' +
    'display:inline-flex;align-items:center;justify-content:center;min-width:48px;height:32px;padding:0 10px;' +
    'border-radius:999px;background:#FFFFFF;color:#111111;font:700 14px/1 Inter,system-ui,sans-serif;' +
    'border:1px solid rgba(17,17,17,0.14);box-shadow:0 1px 2px rgba(17,17,17,.12),0 4px 10px rgba(17,17,17,.14);' +
    'white-space:nowrap;cursor:pointer;box-sizing:border-box">' +
    safe +
    '</div>'
  );
}

export const MAP_FIT_MAX_ZOOM = 15;
export const MAP_FIT_SINGLE_MAX_ZOOM = 14;
export const MAP_CLUSTER_RADIUS_PX = 44;

/** Group pins whose on-screen positions are within radiusPx of each other (greedy, stable order). */
export function clusterPinsByScreen<T extends { lat: number; lng: number }>(
  pins: T[],
  project: (p: T) => { x: number; y: number },
  radiusPx = MAP_CLUSTER_RADIUS_PX,
): T[][] {
  const pts = pins.map((p) => ({ p, ...project(p) }));
  const used = new Array(pts.length).fill(false);
  const groups: T[][] = [];
  for (let i = 0; i < pts.length; i++) {
    if (used[i]) continue;
    used[i] = true;
    const g = [pts[i].p];
    for (let j = i + 1; j < pts.length; j++) {
      if (used[j]) continue;
      const dx = pts[i].x - pts[j].x;
      const dy = pts[i].y - pts[j].y;
      if (dx * dx + dy * dy <= radiusPx * radiusPx) { used[j] = true; g.push(pts[j].p); }
    }
    groups.push(g);
  }
  return groups;
}

/**
 * Designer 02-places-search & 04-map-pins cluster bubble:
 * #111111 circle, white count Inter 14px 800, 40px (46px for 10+), 3px white ring,
 * shadow 0 2px 8px rgba(17,17,17,.28).
 */
export function clusterBubbleHtml(count: number): string {
  const size = count >= 10 ? 46 : 40;
  return (
    '<div class="rhome-osm-cluster" data-count="' + count + '" style="' +
    'width:' + size + 'px;height:' + size + 'px;border-radius:50%;background:#111111;' +
    'border:3px solid #FFFFFF;box-shadow:0 2px 8px rgba(17,17,17,.28);color:#FFFFFF;' +
    'font:800 14px/1 Inter,system-ui,sans-serif;display:flex;align-items:center;justify-content:center;' +
    'cursor:pointer;box-sizing:border-box">' + count + '</div>'
  );
}

const HALO_CSS =
  '2px 0 0 #FFFFFF,-2px 0 0 #FFFFFF,0 2px 0 #FFFFFF,0 -2px 0 #FFFFFF,1.5px 1.5px 0 #FFFFFF,-1.5px 1.5px 0 #FFFFFF,1.5px -1.5px 0 #FFFFFF,-1.5px -1.5px 0 #FFFFFF';

function addBaseTiles(L: any, map: any) {
  let layer: any = null;
  let provider: string | null = null;
  let unsub: (() => void) | null = null;
  const apply = () => {
    const next = currentTileProvider();
    if (next === provider) return;
    provider = next;
    if (layer) { try { map.removeLayer(layer); } catch { /* ignore */ } }
    try { map.attributionControl?.setPrefix(false); } catch { /* ignore */ }
    if (next === 'mapbox') {
      layer = L.tileLayer(mapboxTileTemplate(), { maxZoom: 19, tileSize: 256, attribution: MAPBOX_ATTRIBUTION_HTML }).addTo(map);
      layer.on('tileerror', (ev: any) => { checkMapboxTile(ev?.tile?.src); });
      probeMapbox();
    } else {
      layer = L.tileLayer(OSM_TILE_URL, { maxZoom: 19, attribution: OSM_ATTRIBUTION_HTML }).addTo(map);
    }
    try { map.attributionControl?.setPrefix(false); } catch { /* ignore */ }
  };
  apply();
  unsub = subscribeTileProvider(() => { try { if (map._loaded || map._container) apply(); } catch { /* ignore */ } });
  map.on('unload', () => { try { unsub?.(); } catch { /* ignore */ } });
}

export default function WebGoogleMap({
  center,
  zoom = 12,
  pins = [],
  selectedPois = [],
  style,
  fitPins = false,
  isMobile = false,
  hasPreviewCard = false,
}: Props) {
  const containerRef = useRef<any>(null);
  const mapRef = useRef<any>(null);
  const markersRef = useRef<any[]>([]);
  const [engine, setEngine] = useState<'google' | 'osm' | 'none'>('google');
  const osmMapRef = useRef<any>(null);
  const osmMarkersRef = useRef<any[]>([]);
  const fallbackStarted = useRef(false);
  const [viewTick, setViewTick] = useState(0);
  const [mapOpenTick, setMapOpenTick] = useState(0);
  const [selectedPoiId, setSelectedPoiId] = useState<string | null>(null);
  const [poiAnchor, setPoiAnchor] = useState<{ x: number; y: number } | null>(null);

  const startOsmFallback = (isCancelled: () => boolean) => {
    if (fallbackStarted.current) return;
    fallbackStarted.current = true;
    loadLeaflet()
      .then((L) => {
        if (isCancelled() || !containerRef.current || osmMapRef.current) return;
        const c = center || DEFAULT_CENTER;
        osmMapRef.current = L.map(containerRef.current, { zoomControl: true }).setView([c.lat, c.lng], zoom);
        addBaseTiles(L, osmMapRef.current);
        osmMapRef.current.on('click', () => { setSelectedPoiId(null); });
        setEngine('osm');
        setMapOpenTick((v) => v + 1);
      })
      .catch((e) => { console.warn('[WebGoogleMap] fallback', e); if (!isCancelled()) setEngine('none'); });
  };

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const apiKey = process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY as string | undefined;
    let cancelled = false;
    if (!apiKey) {
      if (!warnedMissingMapsKey) {
        warnedMissingMapsKey = true;
        console.info('[WebGoogleMap] using Mapbox/OSM tiles (Google key stays server-side in places-proxy)');
      }
      startOsmFallback(() => cancelled);
      return () => { cancelled = true; };
    }
    (window as any).gm_authFailure = () => startOsmFallback(() => cancelled);
    loadMaps(apiKey)
      .then((g) => {
        if (cancelled || !containerRef.current) return;
        if (osmMapRef.current) return;
        mapRef.current = new g.maps.Map(containerRef.current, {
          center: center || DEFAULT_CENTER,
          zoom,
          disableDefaultUI: true,
          zoomControl: true,
          gestureHandling: 'greedy',
        });
        setMapOpenTick((v) => v + 1);
        mapRef.current.addListener('zoom_changed', () => setViewTick((v) => v + 1));
      })
      .catch((e) => { console.warn('[WebGoogleMap]', e); startOsmFallback(() => cancelled); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const g = window.google;
    if (!map || !g || !center) return;
    map.panTo(center);
  }, [center?.lat, center?.lng]);

  useEffect(() => {
    const map = mapRef.current;
    const g = window.google;
    if (!map || !g) return;
    markersRef.current.forEach((m) => m.setMap(null));
    markersRef.current = [];
    pins.forEach((p) => {
      const isSel = !!(p.focused || p.selected);
      const marker = new g.maps.Marker({
        position: { lat: p.lat, lng: p.lng },
        map,
        zIndex: isSel ? 999 : undefined,
        label: p.label
          ? { text: p.label, color: p.visited ? '#5F6368' : '#111111', fontSize: '14px', fontWeight: '700' }
          : undefined,
        icon: {
          path: g.maps.SymbolPath.CIRCLE,
          fillColor: isSel ? palette.coral : p.visited ? '#F2F3F5' : '#FFFFFF',
          fillOpacity: 1,
          strokeColor: isSel ? '#111111' : 'rgba(17,17,17,0.14)',
          strokeWeight: isSel ? 2 : 1,
          scale: isSel ? 18 : 16,
        },
      });
      if (p.onPress) marker.addListener('click', p.onPress);
      markersRef.current.push(marker);
    });
  }, [pins]);

  // Leaflet map: price pins, clusters, and z15+ POI pins around selected listing (price pins & clusters always win).
  useEffect(() => {
    const map = osmMapRef.current;
    const L = (window as any).L;
    if (engine !== 'osm' || !map || !L) return;
    osmMarkersRef.current.forEach((m) => map.removeLayer(m));
    osmMarkersRef.current = [];

    const reservedBoxes: RectBox[] = [];

    const drawPin = (p: MapPin) => {
      const isSel = !!(p.focused || p.selected);
      const estW = Math.max(48, (p.label ? p.label.length * 8.5 + 22 : 48) + (p.visited ? 14 : 0));
      const pt = map.latLngToContainerPoint([p.lat, p.lng]);
      reservedBoxes.push({ x: pt.x - estW / 2, y: pt.y - 16, w: estW, h: 32 });

      const icon = L.divIcon({
        className: 'rhome-osm-pin',
        html: osmPinHtml(p),
        iconSize: [estW, 32],
        iconAnchor: [Math.round(estW / 2), 16],
      });
      const m = L.marker([p.lat, p.lng], {
        icon,
        zIndexOffset: isSel ? 1000 : p.visited ? 50 : 200,
        keyboard: true,
        title: p.popup || p.label || 'Listing',
      }).addTo(map);
      if (p.onPress) {
        m.on('click', (ev: any) => {
          try { L.DomEvent.stopPropagation(ev); } catch { /* ignore */ }
          p.onPress?.();
        });
      }
      osmMarkersRef.current.push(m);
    };

    const groups = clusterPinsByScreen(pins, (p) => {
      const pt = map.latLngToContainerPoint([p.lat, p.lng]);
      return { x: pt.x, y: pt.y };
    });

    groups.forEach((g) => {
      if (g.length === 1 || g.some((p) => p.focused || p.selected)) {
        g.forEach(drawPin);
        return;
      }
      const lat = g.reduce((a, p) => a + p.lat, 0) / g.length;
      const lng = g.reduce((a, p) => a + p.lng, 0) / g.length;
      const size = g.length >= 10 ? 46 : 40;
      const pt = map.latLngToContainerPoint([lat, lng]);
      reservedBoxes.push({ x: pt.x - size / 2, y: pt.y - size / 2, w: size, h: size });

      const icon = L.divIcon({
        className: 'rhome-osm-cluster-wrap',
        html: clusterBubbleHtml(g.length),
        iconSize: [size, size],
        iconAnchor: [Math.round(size / 2), Math.round(size / 2)],
      });
      const m = L.marker([lat, lng], {
        icon,
        zIndexOffset: 500,
        keyboard: true,
        title: g.length + ' listings',
      }).addTo(map);

      // Mobile & desktop cluster tap: stop propagation so no listing behind it opens; zoom to cluster bounds (350ms).
      m.on('click', (ev: any) => {
        try {
          L.DomEvent.stopPropagation(ev);
          L.DomEvent.preventDefault(ev);
        } catch { /* ignore */ }
        const sameSpot = g.every((p) => Math.abs(p.lat - g[0].lat) < 1e-6 && Math.abs(p.lng - g[0].lng) < 1e-6);
        if (sameSpot || map.getZoom() >= 18) {
          map.setView([lat, lng], Math.max(map.getZoom(), 18), { animate: true, duration: 0.35 });
          const html = g
            .map((p) => '<div style="font:600 14px Inter,sans-serif;padding:4px 0;cursor:pointer;color:#111111" data-pin="' + escapeHtml(p.id) + '">' + escapeHtml(p.popup || p.label || 'Listing') + '</div>')
            .join('');
          const pop = L.popup({ offset: [0, -20] }).setLatLng([lat, lng]).setContent('<div>' + html + '</div>').openOn(map);
          setTimeout(() => {
            try {
              const el = pop.getElement?.();
              el?.querySelectorAll('[data-pin]').forEach((node: any) => {
                node.addEventListener('click', () => {
                  const pin = g.find((p) => p.id === node.getAttribute('data-pin'));
                  pin?.onPress?.();
                });
              });
            } catch { /* ignore */ }
          }, 0);
          return;
        }
        map.fitBounds(
          g.map((p) => [p.lat, p.lng]),
          { padding: [56, 56], maxZoom: Math.min(18, map.getZoom() + 3), animate: true, duration: 0.35 },
        );
      });
      osmMarkersRef.current.push(m);
    });

    // Designer §6: Places map mini POI pins show ONLY for a selected listing at z15+; price pins & clusters always win.
    const hasSelected = pins.some((p) => p.focused || p.selected);
    const curZoom = map.getZoom();
    if (hasSelected && curZoom >= 15 && selectedPois.length > 0) {
      const sz = map.getSize();
      const poiInputs = selectedPois.map((poi) => {
        const pt = map.latLngToContainerPoint([poi.lat, poi.lng]);
        return { id: poi.id, glyph: poi.glyph, x: Math.round(pt.x), y: Math.round(pt.y), name: poi.name, walkMin: poi.walkMin, selected: selectedPoiId === poi.id };
      });
      const placedPois = runMapPinCollision({
        pins: poiInputs,
        zoom: curZoom,
        width: sz.x,
        height: sz.y,
        reservedBoxes,
      });
      for (const pp of placedPois) {
        const raw = selectedPois.find((x) => x.id === pp.id);
        if (!raw) continue;
        const isPoiSel = selectedPoiId === pp.id;
        const svgStr = (MAP_PIN_SVGS[pp.glyph] ?? MAP_PIN_SVGS.fallback).svg;
        const pinInner = isPoiSel
          ? '<div style="width:36px;height:36px;border-radius:18px;border:2px solid #111111;background:#FFFFFF;display:flex;align-items:center;justify-content:center;box-sizing:border-box">' + svgStr + '</div>'
          : svgStr;
        const a11yLbl = escapeHtml(formatPinAccessibleLabel({ id: raw.id, name: raw.name, glyph: raw.glyph, lat: raw.lat, lng: raw.lng, walkMin: raw.walkMin, lines: raw.lines }));
        const icon = L.divIcon({
          className: 'rhome-places-poi-pin',
          html: '<button type="button" data-pin-card-trigger="true" aria-label="' + a11yLbl + '" aria-haspopup="dialog" aria-expanded="' + (isPoiSel ? 'true' : 'false') + '" style="width:44px;height:44px;padding:0;margin:0;border:none;background:transparent;display:flex;align-items:center;justify-content:center;cursor:pointer">' + pinInner + '</button>',
          iconSize: [44, 44],
          iconAnchor: [22, 22],
        });
        const pm = L.marker([raw.lat, raw.lng], { icon, interactive: true, keyboard: true, zIndexOffset: isPoiSel ? 950 : 10 }).addTo(map);
        pm.on('click', (ev: any) => {
          try { L.DomEvent.stopPropagation(ev); L.DomEvent.preventDefault(ev); } catch { /* ignore */ }
          setSelectedPoiId((cur) => (cur === raw.id ? null : raw.id));
        });
        osmMarkersRef.current.push(pm);
        if (pp.label) {
          const ll = map.containerPointToLatLng([pp.label.x, pp.label.y + 10]);
          const lblHtml =
            '<div class="rhome-places-poi-label" style="white-space:nowrap;font:600 14px/18px Inter,system-ui,sans-serif;color:' +
            pp.labelColor + ';text-shadow:' + HALO_CSS + ';pointer-events:none">' +
            escapeHtml(pp.name) +
            (pp.walkTail ? '<span style="font-weight:400;color:' + WALK_TIME_COLOR + '">' + escapeHtml(pp.walkTail) + '</span>' : '') +
            '</div>';
          const lblIcon = L.divIcon({ className: 'rhome-places-poi-label-wrap', html: lblHtml, iconSize: [pp.label.w, 20], iconAnchor: [0, 10] });
          const lm = L.marker(ll, { icon: lblIcon, interactive: false, zIndexOffset: 15 }).addTo(map);
          osmMarkersRef.current.push(lm);
        }
      }
    }
  }, [pins, selectedPois, selectedPoiId, engine, viewTick]);

  // Keep desktop popover anchor synced with map camera & scroll
  useEffect(() => {
    const map = osmMapRef.current;
    if (!selectedPoiId || !map || !containerRef.current) { setPoiAnchor(null); return; }
    const raw = selectedPois.find((x) => x.id === selectedPoiId);
    if (!raw) { setPoiAnchor(null); return; }
    try {
      const rect = (containerRef.current as HTMLElement).getBoundingClientRect();
      const pt = map.latLngToContainerPoint([raw.lat, raw.lng]);
      setPoiAnchor({ x: rect.left + pt.x, y: rect.top + pt.y });
    } catch { setPoiAnchor(null); }
  }, [selectedPoiId, selectedPois, viewTick]);

  // PIN-CARD-SPEC.md §5: On Places mobile, pan the tapped pin above the sheet (240ms, keep zoom unchanged).
  const handlePlacesSheetHeight = (sheetH: number) => {
    const map = osmMapRef.current;
    if (!isMobile || !map || !selectedPoiId) return;
    const raw = selectedPois.find((x) => x.id === selectedPoiId);
    if (!raw) return;
    try {
      const sz = map.getSize();
      const pt = map.latLngToContainerPoint([raw.lat, raw.lng]);
      const safeBottom = sz.y - sheetH - 16 - 18;
      if (pt.y > safeBottom) {
        const dy = Math.ceil(pt.y - safeBottom);
        const reduce = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
        map.panBy([0, dy], { animate: !reduce, duration: reduce ? 0 : 0.24 });
      }
    } catch { /* ignore */ }
  };

  const activePoiCard: PinCardPoi | null = selectedPoiId
    ? (() => {
        const raw = selectedPois.find((x) => x.id === selectedPoiId);
        return raw ? { id: raw.id, name: raw.name, glyph: raw.glyph, lat: raw.lat, lng: raw.lng, walkMin: raw.walkMin, lines: raw.lines, listingId: raw.listingId } : null;
      })()
    : null;

  // Re-cluster and re-run POI collision when the user zooms or pans.
  useEffect(() => {
    const map = osmMapRef.current;
    if (engine !== 'osm' || !map) return;
    const bump = () => setViewTick((t) => t + 1);
    map.on('zoomend', bump);
    map.on('moveend', bump);
    return () => {
      try { map.off('zoomend', bump); map.off('moveend', bump); } catch { /* ignore */ }
    };
  }, [engine]);

  useEffect(() => {
    const map = osmMapRef.current;
    if (engine !== 'osm' || !map || !center) return;
    map.panTo([center.lat, center.lng], { animate: true, duration: 0.35 });
  }, [center?.lat, center?.lng, engine]);

  const pinKey = pins.map((p) => p.id + '@' + p.lat.toFixed(5) + ',' + p.lng.toFixed(5)).join(',');
  // Fit-to-results: 350ms ease-out; mobile padding top 64, sides 24, bottom 136 (preview) / 64; desktop 48 all sides;
  // max zoom 15 for 2+ results, 14 for 1 result; no camera move on 0 results.
  useEffect(() => {
    if (!fitPins || center) return;
    const t = setTimeout(() => {
      try {
        const osm = osmMapRef.current;
        if (engine === 'osm' && osm) {
          osm.invalidateSize();
          if (!pins.length) return;
          if (pins.length === 1) {
            osm.setView([pins[0].lat, pins[0].lng], MAP_FIT_SINGLE_MAX_ZOOM, { animate: true, duration: 0.35 });
          } else {
            const fitOpts = isMobile
              ? { paddingTopLeft: [24, 64], paddingBottomRight: [24, hasPreviewCard ? 136 : 64], maxZoom: MAP_FIT_MAX_ZOOM, animate: true, duration: 0.35 }
              : { padding: [48, 48], maxZoom: MAP_FIT_MAX_ZOOM, animate: true, duration: 0.35 };
            osm.fitBounds(pins.map((p) => [p.lat, p.lng]), fitOpts);
          }
          setViewTick((v) => v + 1);
          return;
        }
        const g = (window as any).google;
        const gm = mapRef.current;
        if (gm && g?.maps) {
          if (!pins.length) return;
          if (pins.length === 1) { gm.setCenter({ lat: pins[0].lat, lng: pins[0].lng }); gm.setZoom(MAP_FIT_SINGLE_MAX_ZOOM); return; }
          const b = new g.maps.LatLngBounds();
          pins.forEach((p) => b.extend({ lat: p.lat, lng: p.lng }));
          gm.fitBounds(b, 48);
          g.maps.event.addListenerOnce(gm, 'idle', () => { if (gm.getZoom() > MAP_FIT_MAX_ZOOM) gm.setZoom(MAP_FIT_MAX_ZOOM); setViewTick((v) => v + 1); });
        }
      } catch { /* ignore */ }
    }, 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitPins, pinKey, engine, !!center, mapOpenTick, isMobile, hasPreviewCard]);

  useEffect(() => () => {
    try { osmMapRef.current?.remove(); } catch { /* ignore */ }
    osmMapRef.current = null;
  }, []);

  useEffect(() => {
    const map = osmMapRef.current;
    if (engine !== 'osm' || !map) return;
    const t = setTimeout(() => { try { map.invalidateSize(); if (center) map.setView([center.lat, center.lng], zoom); } catch { /* ignore */ } }, 200);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine]);

  if (Platform.OS !== 'web') {
    return <View style={[{ flex: 1, backgroundColor: '#F2F3F5' }, style]} />;
  }

  if (engine === 'none') {
    return (
      <View style={[{ flex: 1, backgroundColor: '#F2F3F5', minHeight: 300, padding: 20, alignItems: 'center', justifyContent: 'center' }, style]} accessibilityRole="alert">
        <Text style={{ fontSize: 16, fontWeight: '700', color: '#111111', textAlign: 'center' }}>The map is not available right now</Text>
        <Text style={{ fontSize: 14, color: '#5F6368', textAlign: 'center', marginTop: 6, maxWidth: 320 }}>
          Listings are still shown in the list.
        </Text>
        {pins.filter((p) => p.onPress && p.label).slice(0, 6).map((p) => (
          <Pressable key={p.id} accessibilityRole="button" onPress={p.onPress} style={{ marginTop: 8 }}>
            <Text style={{ color: '#C62F28', fontWeight: '600' }}>{p.label}</Text>
          </Pressable>
        ))}
      </View>
    );
  }

  return (
    <View style={[{ flex: 1, position: 'relative' as any, backgroundColor: '#F2F3F5', minHeight: 300 }, style]}>
      <View ref={containerRef as any} style={{ flex: 1, width: '100%', height: '100%' }} />
      {activePoiCard ? React.createElement(require('../maps/PinInfoCard').PinInfoCard, {
        poi: activePoiCard,
        map: 'places',
        desktop: !isMobile,
        anchor: poiAnchor,
        onSheetHeight: handlePlacesSheetHeight,
        onClose: () => setSelectedPoiId(null),
      }) : null}
    </View>
  );
}
