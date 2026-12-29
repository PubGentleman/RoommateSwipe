/**
 * Map tile sources (CTO-221, Dec 29 2026): Mapbox Static Tiles (raster, 256px, light-v11) with the previous
 * OpenStreetMap / CARTO tiles as automatic fallback.
 *
 * Mapbox is used only when EXPO_PUBLIC_MAPBOX_TOKEN is set at build time. If a Mapbox tile answers 401, 403 or 429
 * (bad/blocked token or free-tier limit), the whole app switches to the previous tiles for the rest of the session.
 * The token is a public (pk.*) token and is visible in tile URLs by design.
 */
import { useEffect, useState } from 'react';
import { MAP_TILE_STYLE } from '../constants/mapTileStyle';

export type TileProvider = 'mapbox' | 'fallback';

export const MAPBOX_STYLE = MAP_TILE_STYLE.mapboxStyle;
const TILE_SIZE = MAP_TILE_STYLE.tileSize;
export const OSM_TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
export const OSM_ATTRIBUTION_HTML = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
export const MAPBOX_ATTRIBUTION_HTML =
  '&copy; <a href="https://www.mapbox.com/about/maps/" target="_blank" rel="noopener">Mapbox</a> ' +
  '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> ' +
  '<a href="https://www.mapbox.com/map-feedback/" target="_blank" rel="noopener">Improve this map</a>';

const FALLBACK_STATUSES = [401, 403, 429];

export function getMapboxToken(): string {
  const t = process.env.EXPO_PUBLIC_MAPBOX_TOKEN;
  return typeof t === 'string' ? t.trim() : '';
}

export function isMapboxTileUrl(url: string | undefined | null): boolean {
  return !!url && url.indexOf('https://api.mapbox.com/styles/') === 0;
}

export function mapboxTileTemplate(token: string = getMapboxToken()): string {
  return 'https://api.mapbox.com/styles/v1/' + MAPBOX_STYLE + '/tiles/' + TILE_SIZE + '/{z}/{x}/{y}?access_token=' + encodeURIComponent(token);
}

export function mapboxTileUrl(z: number, x: number, y: number, token: string = getMapboxToken()): string {
  return 'https://api.mapbox.com/styles/v1/' + MAPBOX_STYLE + '/tiles/' + TILE_SIZE + '/' + z + '/' + x + '/' + y + '?access_token=' + encodeURIComponent(token);
}

export function osmTileUrl(z: number, x: number, y: number): string {
  return 'https://tile.openstreetmap.org/' + z + '/' + x + '/' + y + '.png';
}

let forcedFallback = false;
const listeners = new Set<(p: TileProvider) => void>();

export function currentTileProvider(): TileProvider {
  return !forcedFallback && getMapboxToken() ? 'mapbox' : 'fallback';
}

export function subscribeTileProvider(fn: (p: TileProvider) => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

/** Switch every map in this session to the previous (OSM/CARTO) tiles. */
export function markMapboxUnavailable(reason?: string): void {
  if (forcedFallback) return;
  forcedFallback = true;
  try { console.info('[mapTiles] Mapbox tiles unavailable' + (reason ? ' (' + reason + ')' : '') + '; using OpenStreetMap tiles'); } catch { /* ignore */ }
  listeners.forEach((fn) => { try { fn('fallback'); } catch { /* ignore */ } });
}

/** Test helper. */
export function resetTileProviderForTests(): void {
  forcedFallback = false;
  probed = null;
}

export function shouldFallbackForStatus(status: number): boolean {
  return FALLBACK_STATUSES.indexOf(status) >= 0;
}

type FetchLike = (url: string, init?: any) => Promise<{ status: number }>;

function doFetch(): FetchLike | null {
  return typeof fetch === 'function' ? (fetch as any) : null;
}

/**
 * Check one Mapbox tile URL's HTTP status (image elements don't expose it). Falls back on 401/403/429.
 * Network errors are ignored (offline shouldn't flip providers).
 */
export async function checkMapboxTile(url: string, fetchImpl: FetchLike | null = doFetch()): Promise<boolean> {
  if (!isMapboxTileUrl(url) || !fetchImpl) return currentTileProvider() === 'mapbox';
  try {
    const r = await fetchImpl(url, { method: 'GET', cache: 'force-cache' });
    if (shouldFallbackForStatus(r.status)) { markMapboxUnavailable('HTTP ' + r.status); return false; }
  } catch { /* ignore */ }
  return currentTileProvider() === 'mapbox';
}

let probed: Promise<boolean> | null = null;

/** Probe Mapbox once per session with a single low-zoom tile (served from the browser cache afterwards). */
export function probeMapbox(fetchImpl?: FetchLike | null): Promise<boolean> {
  if (currentTileProvider() !== 'mapbox') return Promise.resolve(false);
  if (!probed) probed = checkMapboxTile(mapboxTileUrl(0, 0, 0), fetchImpl === undefined ? doFetch() : fetchImpl);
  return probed.then(() => currentTileProvider() === 'mapbox');
}

/** React hook: current tile provider, re-rendering when the session falls back. */
export function useTileProvider(): TileProvider {
  const [p, setP] = useState<TileProvider>(() => currentTileProvider());
  useEffect(() => {
    const unsub = subscribeTileProvider(setP);
    setP(currentTileProvider());
    if (currentTileProvider() === 'mapbox') probeMapbox().then(() => setP(currentTileProvider()));
    return unsub;
  }, []);
  return p;
}

/**
 * JavaScript snippet for Leaflet maps rendered inside HTML strings (WebView / iframe).
 * Adds the Mapbox layer when a token exists, otherwise the fallback layer; swaps to the fallback layer when a
 * Mapbox tile fails and its status is 401/403/429.
 */
export function leafletTileLayerSnippet(opts: { mapVar: string; fallbackUrl: string; fallbackAttribution?: string; token?: string }): string {
  const token = opts.token === undefined ? getMapboxToken() : opts.token;
  const fbAttr = opts.fallbackAttribution ?? '';
  return `(function(){
  var map=${opts.mapVar};
  var FB=${JSON.stringify(opts.fallbackUrl)}, FBATTR=${JSON.stringify(fbAttr)};
  var TOK=${JSON.stringify(token)};
  var MB='https://api.mapbox.com/styles/v1/${MAPBOX_STYLE}/tiles/${TILE_SIZE}/{z}/{x}/{y}?access_token='+encodeURIComponent(TOK);
  var MBATTR=${JSON.stringify(MAPBOX_ATTRIBUTION_HTML)};
  var layer=null, swapped=false, checked={};
  function addFallback(){ if(layer){try{map.removeLayer(layer)}catch(e){} } try{map.attributionControl&&map.attributionControl.remove()}catch(e){} layer=L.tileLayer(FB,{attribution:FBATTR,maxZoom:19}).addTo(map); if(FBATTR){try{L.control.attribution({prefix:false}).addTo(map)}catch(e){}} }
  function swap(){ if(swapped) return; swapped=true; addFallback(); }
  function check(u){ if(swapped||!u||checked[u]) return; checked[u]=1; if(typeof fetch!=='function') return; fetch(u).then(function(r){ if(r.status===401||r.status===403||r.status===429) swap(); }).catch(function(){}); }
  if(!TOK){ addFallback(); return; }
  layer=L.tileLayer(MB,{attribution:MBATTR,maxZoom:19,tileSize:${TILE_SIZE}}).addTo(map);
  try{ map.attributionControl.setPrefix(false); }catch(e){}
  check('https://api.mapbox.com/styles/v1/${MAPBOX_STYLE}/tiles/${TILE_SIZE}/0/0/0?access_token='+encodeURIComponent(TOK));
  layer.on('tileerror', function(ev){ check(ev && ev.tile && ev.tile.src); });
})();`;
}
