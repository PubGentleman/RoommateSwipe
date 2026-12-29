/**
 * Single source of truth for the Rhome Mapbox base style and tile filter policy
 * (Designer 04-map-pins/MAP-PINS-SPEC.md, Dec 29 2026).
 *
 * Custom Studio style "Rhome Streets" (streets-v12 copy with poi/transit/airport labels hidden,
 * motorways recolored #F6E7C8 with #E8D3A6 cases, water #99DDFF, parks #B0E9A5, land #ECE7E4).
 */
export const mapboxStyle = 'rhomeapp/cax3sn6l7kjrmndag4od21acm';

/** No CSS tile filters on any surface. */
export const miniMapWebTileFilter: string | null = null;

/** Request @2x raster tiles (512 device px per 256 CSS px tile) for crisp DPR rendering. */
export const mapboxTileSuffix = '@2x';
