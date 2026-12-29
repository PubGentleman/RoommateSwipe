/**
 * CTO-221: listing address preview on the web create/edit listing screen.
 * Shows Mapbox light-v11 raster tiles (256px) with a coral pin when EXPO_PUBLIC_MAPBOX_TOKEN is set; otherwise, or when
 * Mapbox answers 401/403/429, the previous OpenStreetMap embed (passed in as `fallback`).
 */
import React, { useState } from 'react';
import { Image, View } from 'react-native';
import { palette } from '../../constants/tokens';
import { checkMapboxTile, isMapboxTileUrl, mapboxTileUrl, useTileProvider } from '../../utils/mapTiles';
import { tilesForView } from '../../utils/locationMiniMap';

export default function ListingMapPreviewTiles({ lat, lng, fallback }: { lat: number; lng: number; fallback: React.ReactNode }) {
  const provider = useTileProvider();
  const [size, setSize] = useState({ w: 0, h: 0 });
  if (provider !== 'mapbox') return <>{fallback}</>;
  const view = size.w > 0 && size.h > 0 ? { center: { lat, lng }, zoom: 15, width: size.w, height: size.h } : null;
  const tiles = view ? tilesForView(view, mapboxTileUrl) : [];
  return (
    <View
      style={{ width: '100%', height: '100%', overflow: 'hidden', backgroundColor: '#eef2f5' }}
      onLayout={(e) => {
        const w = Math.round(e.nativeEvent.layout.width), h = Math.round(e.nativeEvent.layout.height);
        if (w > 0 && h > 0) setSize((p) => (p.w === w && p.h === h ? p : { w, h }));
      }}
      testID="listing-map-preview-mapbox"
    >
      {tiles.map((t) => (
        <Image
          key={t.key}
          source={{ uri: t.url }}
          style={{ position: 'absolute', left: t.left, top: t.top, width: t.size + 0.5, height: t.size + 0.5 }}
          onError={() => { if (isMapboxTileUrl(t.url)) checkMapboxTile(t.url); }}
          accessibilityIgnoresInvertColors
        />
      ))}
      {view ? (
        <View pointerEvents="none" style={{ position: 'absolute', left: view.width / 2 - 9, top: view.height / 2 - 9, width: 18, height: 18, borderRadius: 9, backgroundColor: palette.coral, borderWidth: 3, borderColor: '#fff' }} />
      ) : null}
      <View pointerEvents="none" style={{ position: 'absolute', right: 4, bottom: 2, backgroundColor: 'rgba(255,255,255,.8)', paddingHorizontal: 4, borderRadius: 3 }}>
        {React.createElement('span' as any, { style: { fontSize: 10, color: '#333' } }, '© Mapbox © OpenStreetMap')}
      </View>
    </View>
  );
}
