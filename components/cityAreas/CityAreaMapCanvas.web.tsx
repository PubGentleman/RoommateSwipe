import React, { useMemo } from 'react';
import WebGoogleMap, { type MapPin } from '../web/WebGoogleMap';
import type { CityAreaConfig } from '../../constants/cityAreas';

/** Web: reuses WebGoogleMap, which falls back to OpenStreetMap tiles through Leaflet. */
export default function CityAreaMapCanvas({ area, selected, onSelect }: { area: CityAreaConfig; selected: string | null; onSelect: (id: string | null) => void }) {
  const spots = area.nearbySpots;
  const center = useMemo(() => {
    const s = spots.find((x) => x.id === selected);
    if (s) return { lat: s.lat, lng: s.lng };
    if (!spots.length) return area.center;
    const lats = spots.map((x) => x.lat);
    const lngs = spots.map((x) => x.lng);
    return { lat: (Math.min(...lats) + Math.max(...lats)) / 2, lng: (Math.min(...lngs) + Math.max(...lngs)) / 2 };
  }, [spots, selected, area.center]);
  const pins: MapPin[] = useMemo(() => spots.map((s, i) => ({
    id: s.id, lat: s.lat, lng: s.lng, label: String(i + 1), popup: s.name, focused: s.id === selected, onPress: () => onSelect(s.id),
  })), [spots, selected, onSelect]);
  return <WebGoogleMap center={center} zoom={area.zoom} pins={pins} style={{ minHeight: 0 }} />;
}
