import React, { useEffect, useRef, useState } from 'react';
import { Platform, View, Text, Pressable, StyleProp, ViewStyle } from 'react-native';

import { palette } from '../../constants/tokens';
import { MAP_TILE_STYLE } from '../../constants/mapTileStyle';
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
  /** Pass 19: the listing opened via "View on map" — drawn larger with a ring and a label popup. */
  focused?: boolean;
  /** Text for the focused pin's popup (e.g. title · price). */
  popup?: string;
};

type Props = {
  center?: { lat: number; lng: number };
  zoom?: number;
  pins?: MapPin[];
  style?: StyleProp<ViewStyle>;
  /** Frame all pins when no center is given. */
  fitPins?: boolean;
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

// Free fallback map (OpenStreetMap tiles via Leaflet from a CDN) used when this build has no browser Google Maps key, the Google script fails,
// or Google rejects the key. The map is then never "unavailable". Leaflet is only loaded in that case, so Google-key builds are unchanged.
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
 * Pass 19: inline HTML/SVG pin for the OpenStreetMap (Leaflet) fallback. Never uses Leaflet's default PNG marker
 * images (their bundled URLs break), and uses the real Signal Coral color value (a template literal previously wrote
 * the literal text "palette.coral", so pins had no background and were invisible).
 */
export function osmPinHtml(pin: { label?: string; focused?: boolean; popup?: string }, coral: string = palette.coral): string {
  const safe = escapeHtml(pin.label ?? '');
  if (pin.focused) {
    const popup = escapeHtml(pin.popup || pin.label || '');
    return `<div class="rhome-osm-pin-focused" data-focused="true" style="position:relative;display:flex;flex-direction:column;align-items:center;transform:translateY(-14px)">` +
      (popup ? `<div style="position:absolute;bottom:46px;left:50%;transform:translateX(-50%);white-space:nowrap;background:#111111;color:#fff;font:700 12px Inter,sans-serif;padding:5px 9px;border-radius:8px;box-shadow:0 2px 6px rgba(0,0,0,.3)">${popup}</div>` : '') +
      `<div style="width:40px;height:40px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:${coral};border:3px solid #fff;box-shadow:0 0 0 6px rgba(17,17,17,.18),0 2px 6px rgba(0,0,0,.35);display:flex;align-items:center;justify-content:center">` +
      `<span style="transform:rotate(45deg);color:#111111;font:800 10px Inter,sans-serif">${safe}</span></div></div>`;
  }
  return `<div style="min-width:28px;height:28px;padding:0 6px;border-radius:14px;background:${coral};border:2px solid #fff;box-shadow:0 1px 3px rgba(0,0,0,.3);color:#111111;font:700 11px Inter,sans-serif;display:flex;align-items:center;justify-content:center;white-space:nowrap">${safe}</div>`;
}


export const MAP_FIT_MAX_ZOOM = 15;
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

export function clusterBubbleHtml(count: number, coral: string = palette.coral): string {
  const size = count >= 10 ? 46 : 40;
  return '<div class="rhome-osm-cluster" data-count="' + count + '" style="width:' + size + 'px;height:' + size + 'px;border-radius:50%;background:' + coral + ';border:3px solid #fff;box-shadow:0 0 0 5px rgba(255,90,74,.28),0 2px 6px rgba(0,0,0,.3);color:#111111;font:800 14px Inter,sans-serif;display:flex;align-items:center;justify-content:center;cursor:pointer">' + count + '</div>';
}

/**
 * CTO-221: base tiles are Mapbox light-v11 raster tiles (256px) when EXPO_PUBLIC_MAPBOX_TOKEN is set; otherwise, or when
 * Mapbox answers 401/403/429, the previous OpenStreetMap tiles. Pins, clusters and fit-to-results are unchanged.
 */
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
      layer = L.tileLayer(mapboxTileTemplate(), { maxZoom: 19, tileSize: MAP_TILE_STYLE.tileSize, attribution: MAPBOX_ATTRIBUTION_HTML }).addTo(map);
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

export default function WebGoogleMap({ center, zoom = 12, pins = [], style, fitPins = false }: Props) {
  const containerRef = useRef<any>(null);
  const mapRef = useRef<any>(null);
  const markersRef = useRef<any[]>([]);
  // engine: 'google' when a browser key works, 'osm' = free Leaflet/OpenStreetMap fallback, 'none' = even the fallback failed to load.
  const [engine, setEngine] = useState<'google' | 'osm' | 'none'>('google');
  const osmMapRef = useRef<any>(null);
  const osmMarkersRef = useRef<any[]>([]);
  const fallbackStarted = useRef(false);
  const [viewTick, setViewTick] = useState(0);
  const [mapOpenTick, setMapOpenTick] = useState(0);
  const lastFitKey = useRef<string>('');

  const startOsmFallback = (isCancelled: () => boolean) => {
    if (fallbackStarted.current) return;
    fallbackStarted.current = true;
    loadLeaflet()
      .then((L) => {
        if (isCancelled() || !containerRef.current || osmMapRef.current) return;
        const c = center || DEFAULT_CENTER;
        osmMapRef.current = L.map(containerRef.current, { zoomControl: true }).setView([c.lat, c.lng], zoom);
        addBaseTiles(L, osmMapRef.current);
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
        console.info('[WebGoogleMap] using OpenStreetMap tiles (Google key stays server-side in places-proxy)');
      }
      startOsmFallback(() => cancelled);
      return () => { cancelled = true; };
    }
    // Google calls this global when the key is invalid, restricted for this domain, or billing is off.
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
        mapRef.current.setOptions({
          styles: [
            { featureType: 'poi', stylers: [{ visibility: 'off' }] },
            { featureType: 'transit', stylers: [{ visibility: 'off' }] },
          ],
        });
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
      const marker = new g.maps.Marker({
        position: { lat: p.lat, lng: p.lng },
        map,
        zIndex: p.focused ? 999 : undefined,
        label: p.label
          ? { text: p.label, color: '#111111', fontSize: '11px', fontWeight: '700' }
          : undefined,
        icon: {
          path: g.maps.SymbolPath.CIRCLE,
          fillColor: palette.coral,
          fillOpacity: 1,
          strokeColor: '#fff',
          strokeWeight: p.focused ? 4 : 2,
          scale: p.focused ? 20 : 14,
        },
      });
      if (p.focused && (p.popup || p.label)) {
        const info = new g.maps.InfoWindow({ content: `<div style="font:700 12px Inter,sans-serif;color:#111111">${escapeHtml(p.popup || p.label || '')}</div>` });
        info.open({ map, anchor: marker });
        markersRef.current.push({ setMap: () => info.close() });
      }
      if (p.onPress) marker.addListener('click', p.onPress);
      markersRef.current.push(marker);
    });
  }, [pins]);

  // OpenStreetMap fallback: pins, clusters, clicks and re-centering.
  useEffect(() => {
    const map = osmMapRef.current;
    const L = (window as any).L;
    if (engine !== 'osm' || !map || !L) return;
    osmMarkersRef.current.forEach((m) => map.removeLayer(m));
    osmMarkersRef.current = [];
    const drawPin = (p: MapPin) => {
      const icon = L.divIcon({
        className: 'rhome-osm-pin',
        html: osmPinHtml(p),
        iconSize: p.focused ? [40, 48] : [28, 28],
        iconAnchor: p.focused ? [20, 48] : [14, 14],
      });
      const m = L.marker([p.lat, p.lng], { icon, zIndexOffset: p.focused ? 1000 : 0, keyboard: true, title: p.popup || p.label || 'Listing' }).addTo(map);
      if (p.focused && (p.popup || p.label)) {
        try {
          m.bindPopup('<div style="font:700 12px Inter,sans-serif;color:#111111">' + escapeHtml(p.popup || p.label || '') + '</div>', { closeButton: false, autoClose: false, closeOnClick: false, offset: [0, -36] }).openPopup();
        } catch { /* popup optional */ }
      }
      if (p.onPress) m.on('click', p.onPress);
      osmMarkersRef.current.push(m);
    };
    const groups = clusterPinsByScreen(pins, (p) => { const pt = map.latLngToContainerPoint([p.lat, p.lng]); return { x: pt.x, y: pt.y }; });
    groups.forEach((g) => {
      if (g.length === 1 || g.some((p) => p.focused)) { g.forEach(drawPin); return; }
      const lat = g.reduce((a, p) => a + p.lat, 0) / g.length;
      const lng = g.reduce((a, p) => a + p.lng, 0) / g.length;
      const icon = L.divIcon({ className: 'rhome-osm-cluster-wrap', html: clusterBubbleHtml(g.length), iconSize: [46, 46], iconAnchor: [23, 23] });
      const m = L.marker([lat, lng], { icon, keyboard: true, title: g.length + ' listings' }).addTo(map);
      m.on('click', () => {
        const sameSpot = g.every((p) => Math.abs(p.lat - g[0].lat) < 1e-6 && Math.abs(p.lng - g[0].lng) < 1e-6);
        if (sameSpot || map.getZoom() >= 18) {
          // Identical coordinates can never split: zoom in fully and list them.
          map.setView([lat, lng], Math.max(map.getZoom(), 17));
          const html = g.map((p) => '<div style="font:600 12px Inter,sans-serif;padding:2px 0;cursor:pointer" data-pin="' + escapeHtml(p.id) + '">' + escapeHtml(p.popup || p.label || 'Listing') + '</div>').join('');
          const pop = L.popup({ offset: [0, -18] }).setLatLng([lat, lng]).setContent('<div>' + html + '</div>').openOn(map);
          setTimeout(() => {
            try {
              const el = pop.getElement?.();
              el?.querySelectorAll('[data-pin]').forEach((node: any) => {
                node.addEventListener('click', () => { const pin = g.find((p) => p.id === node.getAttribute('data-pin')); pin?.onPress?.(); });
              });
            } catch { /* ignore */ }
          }, 0);
          return;
        }
        map.fitBounds(g.map((p) => [p.lat, p.lng]), { padding: [56, 56], maxZoom: Math.min(18, map.getZoom() + 3) });
      });
      osmMarkersRef.current.push(m);
    });
  }, [pins, engine, viewTick]);

  // Re-cluster when the user zooms or pans.
  useEffect(() => {
    const map = osmMapRef.current;
    if (engine !== 'osm' || !map) return;
    const bump = () => setViewTick((t) => t + 1);
    map.on('zoomend', bump);
    return () => { try { map.off('zoomend', bump); } catch { /* ignore */ } };
  }, [engine]);

  useEffect(() => {
    const map = osmMapRef.current;
    if (engine !== 'osm' || !map || !center) return;
    map.panTo([center.lat, center.lng]);
  }, [center?.lat, center?.lng, engine]);

  const pinKey = pins.map((p) => p.id + '@' + p.lat.toFixed(5) + ',' + p.lng.toFixed(5)).join(',');
  // Dec 29 (Errol): when the map opens, and after any search or filter change, frame the current results.
  useEffect(() => {
    if (!fitPins || center) return;
    const t = setTimeout(() => {
      try {
        const osm = osmMapRef.current;
        if (engine === 'osm' && osm) {
          osm.invalidateSize();
          if (!pins.length) return;
          if (pins.length === 1) osm.setView([pins[0].lat, pins[0].lng], MAP_FIT_MAX_ZOOM);
          else osm.fitBounds(pins.map((p) => [p.lat, p.lng]), { padding: [48, 48], maxZoom: MAP_FIT_MAX_ZOOM });
          setViewTick((v) => v + 1);
          return;
        }
        const g = (window as any).google;
        const gm = mapRef.current;
        if (gm && g?.maps) {
          if (!pins.length) return;
          if (pins.length === 1) { gm.setCenter({ lat: pins[0].lat, lng: pins[0].lng }); gm.setZoom(MAP_FIT_MAX_ZOOM); return; }
          const b = new g.maps.LatLngBounds();
          pins.forEach((p) => b.extend({ lat: p.lat, lng: p.lng }));
          gm.fitBounds(b, 48);
          g.maps.event.addListenerOnce(gm, 'idle', () => { if (gm.getZoom() > MAP_FIT_MAX_ZOOM) gm.setZoom(MAP_FIT_MAX_ZOOM); setViewTick((v) => v + 1); });
        }
      } catch { /* ignore */ }
    }, 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitPins, pinKey, engine, !!center, mapOpenTick]);

  useEffect(() => () => {
    try { osmMapRef.current?.remove(); } catch { /* ignore */ }
    osmMapRef.current = null;
  }, []);

  // Leaflet measures its container when created; the pane can still be laying out then (blank/offset tiles).
  useEffect(() => {
    const map = osmMapRef.current;
    if (engine !== 'osm' || !map) return;
    const t = setTimeout(() => { try { map.invalidateSize(); if (center) map.setView([center.lat, center.lng], zoom); } catch { /* ignore */ } }, 200);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine]);

  if (Platform.OS !== 'web') {
    return <View style={[{ flex: 1, backgroundColor: '#eef2f5' }, style]} />;
  }

  if (engine === 'none') {
    return (
      <View style={[{ flex: 1, backgroundColor: '#eef2f5', minHeight: 300, padding: 20, alignItems: 'center', justifyContent: 'center' }, style]} accessibilityRole="alert">
        <Text style={{ fontSize: 16, fontWeight: '700', color: '#1A1A1A', textAlign: 'center' }}>The map is not available right now</Text>
        <Text style={{ fontSize: 14, color: '#4B5563', textAlign: 'center', marginTop: 6, maxWidth: 320 }}>
          Listings are still shown in the list.
        </Text>
        {pins.filter((p) => p.onPress && p.label).slice(0, 6).map((p) => (
          <Pressable key={p.id} accessibilityRole="button" onPress={p.onPress} style={{ marginTop: 8 }}>
            <Text style={{ color: '#C2281F', fontWeight: '600' }}>{p.label}</Text>
          </Pressable>
        ))}
      </View>
    );
  }

  return (
    <View
      ref={containerRef as any}
      style={[{ flex: 1, backgroundColor: '#eef2f5', minHeight: 300 }, style]}
    />
  );
}
