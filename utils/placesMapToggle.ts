/** Places Map / List toggle, shared by native and web. */
export type PlacesDisplayMode = 'grid' | 'list' | 'map';

export function placesMapToggleLabel(mapOpen: boolean): 'Map' | 'List' {
  return mapOpen ? 'List' : 'Map';
}

export function nextPlacesDisplayMode(mode: PlacesDisplayMode): PlacesDisplayMode {
  return mode === 'map' ? 'list' : 'map';
}

export function placesMapToggleChip(mode: PlacesDisplayMode, setMode: (m: PlacesDisplayMode) => void) {
  const mapOpen = mode === 'map';
  return {
    key: 'map',
    label: placesMapToggleLabel(mapOpen),
    icon: mapOpen ? 'list' : 'map',
    active: mapOpen,
    plain: true,
    onPress: () => setMode(nextPlacesDisplayMode(mode)),
  };
}
