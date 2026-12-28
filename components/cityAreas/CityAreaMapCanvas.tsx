import React, { useMemo } from 'react';
import InteractiveMapView from '../InteractiveMapView';
import type { CityAreaConfig } from '../../constants/cityAreas';

const NO_PROPERTIES: any[] = [];
const NO_SAVED = new Set<string>();
const NO_HOSTS = new Map<string, any>();
const noop = () => undefined;

/** Native: reuses the app's Leaflet InteractiveMapView with point-of-interest pins. */
export default function CityAreaMapCanvas({ area, onSelect }: { area: CityAreaConfig; selected: string | null; onSelect: (id: string | null) => void }) {
  const pins = useMemo(() => area.nearbySpots.map((s, i) => ({ id: s.id, lat: s.lat, lng: s.lng, label: String(i + 1) })), [area]);
  return (
    <InteractiveMapView
      properties={NO_PROPERTIES}
      savedPropertyIds={NO_SAVED}
      hostProfiles={NO_HOSTS}
      currentUser={null}
      onPropertySelect={noop}
      onSaveToggle={noop}
      initialCenter={area.center}
      bottomInset={0}
      spotPins={pins}
      onSpotSelect={onSelect}
    />
  );
}
