import React, { useEffect, useRef, useState } from 'react';
import { Platform, View, Text, Pressable, StyleProp, ViewStyle } from 'react-native';

import { palette } from '../../constants/tokens';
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
};

type Props = {
  center?: { lat: number; lng: number };
  zoom?: number;
  pins?: MapPin[];
  style?: StyleProp<ViewStyle>;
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

export default function WebGoogleMap({ center, zoom = 12, pins = [], style }: Props) {
  const containerRef = useRef<any>(null);
  const mapRef = useRef<any>(null);
  const markersRef = useRef<any[]>([]);
  // engine: 'google' when a browser key works, 'osm' = free Leaflet/OpenStreetMap fallback, 'none' = even the fallback failed to load.
  const [engine, setEngine] = useState<'google' | 'osm' | 'none'>('google');
  const osmMapRef = useRef<any>(null);
  const osmMarkersRef = useRef<any[]>([]);
  const fallbackStarted = useRef(false);

  const startOsmFallback = (isCancelled: () => boolean) => {
    if (fallbackStarted.current) return;
    fallbackStarted.current = true;
    loadLeaflet()
      .then((L) => {
        if (isCancelled() || !containerRef.current || osmMapRef.current) return;
        const c = center || DEFAULT_CENTER;
        osmMapRef.current = L.map(containerRef.current, { zoomControl: true }).setView([c.lat, c.lng], zoom);
        L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
          maxZoom: 19,
          attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        }).addTo(osmMapRef.current);
        setEngine('osm');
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
        label: p.label
          ? { text: p.label, color: '#fff', fontSize: '11px', fontWeight: '700' }
          : undefined,
        icon: {
          path: g.maps.SymbolPath.CIRCLE,
          fillColor: palette.coral,
          fillOpacity: 1,
          strokeColor: '#fff',
          strokeWeight: 2,
          scale: 14,
        },
      });
      if (p.onPress) marker.addListener('click', p.onPress);
      markersRef.current.push(marker);
    });
  }, [pins]);

  // OpenStreetMap fallback: pins, clicks and re-centering.
  useEffect(() => {
    const map = osmMapRef.current;
    const L = (window as any).L;
    if (engine !== 'osm' || !map || !L) return;
    osmMarkersRef.current.forEach((m) => map.removeLayer(m));
    osmMarkersRef.current = [];
    pins.forEach((p) => {
      const safe = String(p.label ?? '').replace(/[<>&"]/g, '');
      const icon = L.divIcon({
        className: 'rhome-osm-pin',
        html: `<div style="width:28px;height:28px;border-radius:50%;background:palette.coral;border:2px solid #fff;box-shadow:0 1px 3px rgba(0,0,0,.3);color:#fff;font:700 11px sans-serif;display:flex;align-items:center;justify-content:center">${safe}</div>`,
        iconSize: [28, 28],
        iconAnchor: [14, 14],
      });
      const m = L.marker([p.lat, p.lng], { icon }).addTo(map);
      if (p.onPress) m.on('click', p.onPress);
      osmMarkersRef.current.push(m);
    });
  }, [pins, engine]);

  useEffect(() => {
    const map = osmMapRef.current;
    if (engine !== 'osm' || !map || !center) return;
    map.panTo([center.lat, center.lng]);
  }, [center?.lat, center?.lng, engine]);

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
