/**
 * Map tile look: the ONE place for the Mapbox style and tile treatment (CTO-221, Dec 29 2026).
 * Designer owns these visual choices. Values below are the provisional defaults shipped for testing;
 * change them here only, following Designer's spec, and every map surface picks them up.
 */
export const MAP_TILE_STYLE = {
  /** Mapbox style id used for raster tiles, e.g. 'mapbox/light-v11' or 'mapbox/streets-v12'. */
  mapboxStyle: 'mapbox/light-v11',
  /** Raster tile size in px (256 keeps requests and bytes low). */
  tileSize: 256 as 256 | 512,
  /**
   * CSS filter applied to the Location mini map tiles on web (existing pre-Mapbox treatment, unchanged).
   * Native mini map tiles were never filtered.
   */
  miniMapWebTileFilter: 'grayscale(.78) sepia(.12) brightness(1.12) contrast(.80)' as string | null,
} as const;
