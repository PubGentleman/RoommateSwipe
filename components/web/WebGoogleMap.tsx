import React, { useEffect, useRef, useState } from 'react';
import { Platform, View, Text, Pressable, StyleProp, ViewStyle } from 'react-native';

declare global {
  interface Window {
    google?: any;
    __rhomeGmapsPromise?: Promise<any>;
  }
}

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

export default function WebGoogleMap({ center, zoom = 12, pins = [], style }: Props) {
  const containerRef = useRef<any>(null);
  const mapRef = useRef<any>(null);
  const markersRef = useRef<any[]>([]);
  // 'unavailable' = no Maps key in this build, the script failed to load, or Google rejected the key. Show a message, not a blank box.
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const apiKey = process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY as string | undefined;
    if (!apiKey) {
      console.warn('[WebGoogleMap] missing EXPO_PUBLIC_GOOGLE_MAPS_API_KEY');
      setUnavailable(true);
      return;
    }
    // Google calls this global when the key is invalid, restricted for this domain, or billing is off.
    (window as any).gm_authFailure = () => setUnavailable(true);
    let cancelled = false;
    loadMaps(apiKey)
      .then((g) => {
        if (cancelled || !containerRef.current) return;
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
      .catch((e) => { console.warn('[WebGoogleMap]', e); if (!cancelled) setUnavailable(true); });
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
          fillColor: '#FF6B6B',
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

  if (Platform.OS !== 'web') {
    return <View style={[{ flex: 1, backgroundColor: '#eef2f5' }, style]} />;
  }

  if (unavailable) {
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
