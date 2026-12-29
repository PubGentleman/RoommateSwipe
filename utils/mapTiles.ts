/**
 * Map tile sources (CTO-221 / CTO-225, Dec 29 2026): Mapbox Static Tiles (@2x raster, custom Rhome Streets style)
 * with OpenStreetMap / CARTO tiles as automatic fallback.
 *
 * Mapbox is used only when EXPO_PUBLIC_MAPBOX_TOKEN is set at build time. On 401, 403 or 429, repeated tile load errors,
 * network errors, or a tile load timeout, the whole app switches to the fallback tiles for the rest of the session.
 * The token is a public (pk.*) token and is visible in tile URLs by design.
 */
import { useEffect, useRef, useState } from 'react';
import { mapboxStyle, mapboxTileSuffix } from '../constants/mapTileStyle';

export type TileProvider = 'mapbox' | 'fallback';

export const MAPBOX_STYLE = mapboxStyle;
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
  return 'https://api.mapbox.com/styles/v1/' + MAPBOX_STYLE + '/tiles/256/{z}/{x}/{y}' + mapboxTileSuffix + '?access_token=' + encodeURIComponent(token);
}

export function mapboxTileUrl(z: number, x: number, y: number, token: string = getMapboxToken()): string {
  return 'https://api.mapbox.com/styles/v1/' + MAPBOX_STYLE + '/tiles/256/' + z + '/' + x + '/' + y + mapboxTileSuffix + '?access_token=' + encodeURIComponent(token);
}

export function osmTileUrl(z: number, x: number, y: number): string {
  return 'https://tile.openstreetmap.org/' + z + '/' + x + '/' + y + '.png';
}

export const MAPBOX_TILE_TIMEOUT_MS = 4000;
export const MAPBOX_TILE_FAILURE_LIMIT = 2;

let forcedFallback = false;
const listeners = new Set<(p: TileProvider) => void>();
const timers = new Set<ReturnType<typeof setTimeout>>();
let failedTiles = new Set<string>();
let singleFailureTimer: ReturnType<typeof setTimeout> | null = null;
let displayedTileLoaded = false;
let generation = 0;

function timer(fn: () => void): ReturnType<typeof setTimeout> {
  const id = setTimeout(() => { timers.delete(id); fn(); }, MAPBOX_TILE_TIMEOUT_MS);
  timers.add(id);
  return id;
}
function clear(id: ReturnType<typeof setTimeout> | null | undefined): void {
  if (id != null) { clearTimeout(id); timers.delete(id); }
}
function clearAll(): void {
  timers.forEach((id) => clearTimeout(id));
  timers.clear();
  singleFailureTimer = null;
}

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
  clearAll();
  try { console.info('[mapTiles] Mapbox tiles unavailable' + (reason ? ' (' + reason + ')' : '') + '; using OpenStreetMap tiles'); } catch { /* ignore */ }
  listeners.forEach((fn) => { try { fn('fallback'); } catch { /* ignore */ } });
}

/** Test helper. */
export function resetTileProviderForTests(): void {
  clearAll();
  generation++;
  forcedFallback = false;
  probed = null;
  failedTiles = new Set<string>();
  displayedTileLoaded = false;
}

export function shouldFallbackForStatus(status: number): boolean {
  return FALLBACK_STATUSES.indexOf(status) >= 0;
}

function recordFailure(url: string): void {
  if (currentTileProvider() !== 'mapbox') return;
  failedTiles.add(url || 'unknown-tile');
  if (failedTiles.size >= MAPBOX_TILE_FAILURE_LIMIT) {
    markMapboxUnavailable('tile load error');
    return;
  }
  // A single failure also falls back if no displayed Mapbox tile has loaded.
  if (singleFailureTimer == null) {
    singleFailureTimer = timer(() => {
      singleFailureTimer = null;
      if (!displayedTileLoaded) markMapboxUnavailable('tile load error');
    });
  }
}

/** Called directly when a displayed Mapbox tile fails, including network errors with no HTTP status. */
export function reportMapboxTileError(url?: string | null): void {
  if (url && !isMapboxTileUrl(url)) return;
  recordFailure(url || '');
  // Preserve the immediate switch for token and rate-limit errors.
  if (url && currentTileProvider() === 'mapbox') void checkMapboxTile(url);
}

/** Watch one displayed tile. Cancel when it unmounts or Leaflet discards it while panning. */
export function watchMapboxTile(url: string): { loaded: () => void; cancel: () => void } {
  if (!isMapboxTileUrl(url) || currentTileProvider() !== 'mapbox') {
    return { loaded: () => {}, cancel: () => {} };
  }
  let active = true;
  const id = timer(() => {
    if (!active) return;
    active = false;
    markMapboxUnavailable('tile load timeout');
  });
  const cancel = () => { active = false; clear(id); };
  return {
    loaded: () => {
      displayedTileLoaded = true;
      cancel();
    },
    cancel,
  };
}

/** Attach fallback monitoring to a Leaflet layer. Call before adding the layer to the map. */
export function monitorLeafletMapboxLayer(layer: any, map: any): void {
  const watches = new Map<any, ReturnType<typeof watchMapboxTile>>();
  const finish = (ev: any, loaded: boolean) => {
    const tile = ev?.tile;
    const w = watches.get(tile);
    if (w) {
      if (loaded) w.loaded(); else w.cancel();
      watches.delete(tile);
    } else if (loaded && isMapboxTileUrl(tile?.src || tile?.currentSrc)) {
      displayedTileLoaded = true;
    }
  };
  const cleanup = () => {
    watches.forEach((w) => w.cancel());
    watches.clear();
  };
  layer.on('tileloadstart', (ev: any) => {
    const tile = ev?.tile;
    if (!tile) return;
    watches.get(tile)?.cancel();
    watches.delete(tile);
    const url = tile.src || tile.currentSrc || '';
    if (isMapboxTileUrl(url)) watches.set(tile, watchMapboxTile(url));
  });
  layer.on('tileload', (ev: any) => finish(ev, true));
  layer.on('tileerror', (ev: any) => {
    finish(ev, false);
    reportMapboxTileError(ev?.tile?.src || ev?.tile?.currentSrc);
  });
  layer.on('tileabort', (ev: any) => finish(ev, false));
  layer.on('tileunload', (ev: any) => finish(ev, false));
  layer.on('remove', cleanup);
  map.on('unload', cleanup);
}

type FetchLike = (url: string, init?: any) => Promise<{ status: number }>;

function doFetch(): FetchLike | null {
  return typeof fetch === 'function' ? (fetch as any) : null;
}

/** Probe or recheck a Mapbox tile. Any HTTP error, network error or timeout counts toward fallback. */
export async function checkMapboxTile(url: string, fetchImpl: FetchLike | null = doFetch()): Promise<boolean> {
  if (!isMapboxTileUrl(url) || currentTileProvider() !== 'mapbox') return currentTileProvider() === 'mapbox';
  if (!fetchImpl) {
    recordFailure(url);
    return currentTileProvider() === 'mapbox';
  }
  const gen = generation;
  let id: ReturnType<typeof setTimeout> | null = null;
  let controller: AbortController | null = null;
  try { if (typeof AbortController !== 'undefined') controller = new AbortController(); } catch { /* ignore */ }
  let settled = false;
  await new Promise<void>((resolve) => {
    const done = () => {
      if (settled) return false;
      settled = true;
      clear(id);
      resolve();
      return gen === generation;
    };
    id = timer(() => {
      id = null;
      if (!done()) return;
      try { controller?.abort(); } catch { /* ignore */ }
      if (!displayedTileLoaded) markMapboxUnavailable('tile probe timeout');
    });
    const init: any = { method: 'GET', cache: 'force-cache' };
    if (controller) init.signal = controller.signal;
    let request: Promise<{ status: number }>;
    try { request = Promise.resolve(fetchImpl(url, init)); }
    catch (e) { request = Promise.reject(e); }
    request.then((r) => {
      if (!done()) return;
      if (shouldFallbackForStatus(r.status)) markMapboxUnavailable('HTTP ' + r.status);
      else if (r.status < 200 || r.status >= 300) recordFailure(url);
    }, () => {
      if (done()) recordFailure(url);
    });
  });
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

export type MapTileWatch = ReturnType<typeof watchMapboxTile>;

/** Timeout hook for a React Native Image tile (web, iOS and Android). */
export function useMapboxImageTile(url: string) {
  const loadedUrl = useRef<string | null>(null);
  const watch = useRef<MapTileWatch | null>(null);
  useEffect(() => {
    if (!isMapboxTileUrl(url)) return;
    if (loadedUrl.current === url) return;
    const w = watchMapboxTile(url);
    watch.current = w;
    return () => {
      w.cancel();
      if (watch.current === w) watch.current = null;
    };
  }, [url]);
  return {
    onLoad: () => { loadedUrl.current = url; watch.current?.loaded(); },
    onError: () => {
      watch.current?.cancel();
      if (isMapboxTileUrl(url)) reportMapboxTileError(url);
    },
  };
}

/**
 * JavaScript snippet for Leaflet maps rendered inside HTML strings (WebView / iframe).
 * Adds the Mapbox @2x layer when a token exists, otherwise the fallback layer; swaps to the fallback layer on
 * tile errors, network errors or a load timeout.
 */
export function leafletTileLayerSnippet(opts: { mapVar: string; fallbackUrl: string; fallbackAttribution?: string; token?: string }): string {
  const token = opts.token === undefined ? getMapboxToken() : opts.token;
  const fbAttr = opts.fallbackAttribution ?? '';
  return `(function(map){
  var FB=${JSON.stringify(opts.fallbackUrl)}, FBATTR=${JSON.stringify(fbAttr)};
  var TOK=${JSON.stringify(token)};
  var MB='https://api.mapbox.com/styles/v1/${MAPBOX_STYLE}/tiles/256/{z}/{x}/{y}${mapboxTileSuffix}?access_token='+encodeURIComponent(TOK);
  var MBATTR=${JSON.stringify(MAPBOX_ATTRIBUTION_HTML)};
  var layer=null, swapped=false, checked={}, failed={}, failures=0, timers=[], pending=[], loaded=false, single=null;
  var TIMEOUT=${MAPBOX_TILE_TIMEOUT_MS}, LIMIT=${MAPBOX_TILE_FAILURE_LIMIT};
  function later(fn){ var t=setTimeout(function(){ fn(); },TIMEOUT); timers.push(t); return t; }
  function cleanup(){ timers.forEach(function(t){clearTimeout(t);}); timers=[]; pending=[]; single=null; }
  function addFallback(){ if(layer){try{map.removeLayer(layer)}catch(e){} } try{map.attributionControl&&map.attributionControl.remove()}catch(e){} layer=L.tileLayer(FB,{attribution:FBATTR,maxZoom:19}).addTo(map); if(FBATTR){try{L.control.attribution({prefix:false}).addTo(map)}catch(e){}} }
  function swap(){ if(swapped) return; swapped=true; cleanup(); addFallback(); }
  function fail(u){
    if(swapped) return;
    u=u||'unknown-tile';
    if(!failed[u]){failed[u]=1;failures++;}
    if(failures>=LIMIT){swap();return;}
    if(!single){single=later(function(){single=null;if(!loaded)swap();});}
  }
  function check(u){
    if(swapped||!u||checked[u]) return; checked[u]=1;
    if(typeof fetch!=='function') return;
    var probe=later(function(){if(!swapped&&!loaded)swap();});
    try{
      fetch(u).then(function(r){
        clearTimeout(probe); if(swapped)return;
        if(r.status===401||r.status===403||r.status===429)swap();
        else if(r.status<200||r.status>=300)fail(u);
      }).catch(function(){clearTimeout(probe);fail(u);});
    }catch(e){clearTimeout(probe);fail(u);}
  }
  function find(tile){for(var i=0;i<pending.length;i++){if(pending[i].tile===tile)return i;}return -1;}
  function end(ev){var i=find(ev&&ev.tile);if(i>=0){clearTimeout(pending[i].timer);pending.splice(i,1);}}
  function urlOf(ev){var t=ev&&ev.tile;return t?(t.src||t.currentSrc||''):'';}
  if(!TOK){ addFallback(); return; }
  layer=L.tileLayer(MB,{attribution:MBATTR,maxZoom:19,tileSize:256});
  layer.on('tileloadstart',function(ev){
    if(swapped||!ev||!ev.tile)return;end(ev);
    var t=later(function(){if(!swapped)swap();});
    pending.push({tile:ev.tile,timer:t});
  });
  layer.on('tileload',function(ev){if(swapped)return;loaded=true;end(ev);});
  layer.on('tileerror',function(ev){if(swapped)return;end(ev);var u=urlOf(ev);fail(u);if(!swapped&&u)check(u);});
  layer.on('tileabort',end);
  layer.on('tileunload',end);
  map.on('unload',cleanup);
  layer.addTo(map);
  try{ map.attributionControl.setPrefix(false); }catch(e){}
  check('https://api.mapbox.com/styles/v1/${MAPBOX_STYLE}/tiles/256/0/0/0${mapboxTileSuffix}?access_token='+encodeURIComponent(TOK));
})(${opts.mapVar});`;
}
