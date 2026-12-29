import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import {
  checkMapboxTile, currentTileProvider, leafletTileLayerSnippet, mapboxTileUrl, monitorLeafletMapboxLayer,
  probeMapbox, reportMapboxTileError, resetTileProviderForTests, watchMapboxTile,
  MAPBOX_TILE_TIMEOUT_MS, OSM_TILE_URL, OSM_ATTRIBUTION_HTML,
} from '../utils/mapTiles';

const tile = (x = 1) => mapboxTileUrl(15, x, 2);

function emitter() {
  const events: Record<string, ((ev: any) => void)[]> = {};
  return {
    on(name: string, fn: (ev: any) => void) { (events[name] ||= []).push(fn); return this; },
    fire(name: string, ev?: any) { for (const fn of events[name] || []) fn(ev); },
  };
}

function leaflet() {
  const map: any = Object.assign(emitter(), { attributionControl: { setPrefix() {}, remove() {} }, removeLayer() {} });
  const layers: any[] = [];
  const L = {
    tileLayer(url: string, options: any) {
      const layer: any = Object.assign(emitter(), { url, options });
      layer.addTo = () => layer;
      layers.push(layer);
      return layer;
    },
    control: { attribution: () => ({ addTo() {} }) },
  };
  return { map, layers, L };
}

const flush = async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); };

describe('Mapbox network error and timeout fallback', () => {
  const prev = process.env.EXPO_PUBLIC_MAPBOX_TOKEN;
  beforeEach(() => {
    vi.useFakeTimers();
    resetTileProviderForTests();
    process.env.EXPO_PUBLIC_MAPBOX_TOKEN = 'pk.test-token';
  });
  afterEach(() => {
    resetTileProviderForTests();
    vi.unstubAllGlobals();
    vi.useRealTimers();
    if (prev === undefined) delete process.env.EXPO_PUBLIC_MAPBOX_TOKEN;
    else process.env.EXPO_PUBLIC_MAPBOX_TOKEN = prev;
  });

  it('deduplicates failures for the same tile and immediately falls back after two failed tiles', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
    reportMapboxTileError(tile(1));
    reportMapboxTileError(tile(1));
    await flush();
    expect(currentTileProvider()).toBe('mapbox');
    reportMapboxTileError(tile(2));
    expect(currentTileProvider()).toBe('fallback');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('falls back after a single failed probe when no displayed tile loads', async () => {
    expect(await probeMapbox(async () => { throw new TypeError('Network request failed'); })).toBe(true);
    vi.advanceTimersByTime(MAPBOX_TILE_TIMEOUT_MS - 1);
    expect(currentTileProvider()).toBe('mapbox');
    vi.advanceTimersByTime(1);
    expect(currentTileProvider()).toBe('fallback');
  });

  for (const status of [400, 404, 500, 502, 503]) {
    it('falls back when Mapbox returns HTTP ' + status, async () => {
      await probeMapbox(async () => ({ status }));
      await checkMapboxTile(tile(), async () => ({ status }));
      expect(currentTileProvider()).toBe('fallback');
    });
  }

  it('falls back when the initial probe never responds', async () => {
    const p = probeMapbox(() => new Promise(() => {}));
    await vi.advanceTimersByTimeAsync(MAPBOX_TILE_TIMEOUT_MS - 1);
    expect(currentTileProvider()).toBe('mapbox');
    await vi.advanceTimersByTimeAsync(1);
    expect(await p).toBe(false);
    expect(currentTileProvider()).toBe('fallback');
  });

  it('falls back when a later Places map tile hangs even if the probe succeeded', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ status: 200 })));
    await probeMapbox();
    const { map, layers, L } = leaflet();
    const layer = L.tileLayer('mapbox', {});
    monitorLeafletMapboxLayer(layer, map);
    const first = { src: tile(1) };
    layer.fire('tileloadstart', { tile: first });
    layer.fire('tileload', { tile: first });
    const later = { src: tile(2) };
    layer.fire('tileloadstart', { tile: later });
    vi.advanceTimersByTime(MAPBOX_TILE_TIMEOUT_MS);
    expect(currentTileProvider()).toBe('fallback');
  });

  it('switches from Places map tile errors without relying on the probe succeeding', () => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})));
    const { map, L } = leaflet();
    const layer = L.tileLayer('mapbox', {});
    monitorLeafletMapboxLayer(layer, map);
    for (const x of [1, 2]) {
      const t = { src: tile(x) };
      layer.fire('tileloadstart', { tile: t });
      layer.fire('tileerror', { tile: t });
    }
    expect(currentTileProvider()).toBe('fallback');
  });

  it('keeps Mapbox when tiles load, are cancelled while panning, or the map unmounts', async () => {
    const a = watchMapboxTile(tile(1));
    a.loaded();
    const b = watchMapboxTile(tile(2));
    b.cancel();
    const { map, L } = leaflet();
    const layer = L.tileLayer('mapbox', {});
    monitorLeafletMapboxLayer(layer, map);
    const discarded = { src: tile(3) };
    layer.fire('tileloadstart', { tile: discarded });
    layer.fire('tileabort', { tile: discarded });
    const unloaded = { src: tile(4) };
    layer.fire('tileloadstart', { tile: unloaded });
    layer.fire('tileunload', { tile: unloaded });
    layer.fire('tileloadstart', { tile: { src: tile(5) } });
    map.fire('unload');
    await probeMapbox(async () => ({ status: 200 }));
    vi.advanceTimersByTime(10000);
    expect(currentTileProvider()).toBe('mapbox');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('ignores errors from OpenStreetMap fallback tiles', async () => {
    reportMapboxTileError('https://tile.openstreetmap.org/1/1/1.png');
    reportMapboxTileError('https://tile.openstreetmap.org/1/1/0.png');
    vi.advanceTimersByTime(10000);
    expect(currentTileProvider()).toBe('mapbox');
  });

  describe('embedded Leaflet map used by native WebViews', () => {
    function setup(fetchImpl: any) {
      const env = leaflet();
      const code = leafletTileLayerSnippet({ mapVar: 'map', fallbackUrl: OSM_TILE_URL, fallbackAttribution: OSM_ATTRIBUTION_HTML });
      vm.runInNewContext(code, { map: env.map, L: env.L, fetch: fetchImpl, setTimeout, clearTimeout, encodeURIComponent });
      return env;
    }

    it('switches to OSM on network errors', async () => {
      const { layers } = setup(async () => { throw new TypeError('Network request failed'); });
      await flush();
      layers[0].fire('tileerror', { tile: { src: tile(1) } });
      expect(layers.map(l => l.url)).toEqual([expect.stringContaining('api.mapbox.com'), OSM_TILE_URL]);
    });

    it('switches to OSM when tiles hang', async () => {
      const { layers } = setup(async () => ({ status: 200 }));
      await flush();
      layers[0].fire('tileloadstart', { tile: { src: tile(1) } });
      vi.advanceTimersByTime(MAPBOX_TILE_TIMEOUT_MS);
      expect(layers[layers.length - 1].url).toBe(OSM_TILE_URL);
    });

    it('still switches immediately on HTTP 403', async () => {
      const { layers } = setup(async () => ({ status: 403 }));
      await flush();
      expect(layers[layers.length - 1].url).toBe(OSM_TILE_URL);
    });

    it('keeps healthy Mapbox tiles and cleans up on unmount', async () => {
      const { layers, map } = setup(async () => ({ status: 200 }));
      const t = { src: tile(1) };
      layers[0].fire('tileloadstart', { tile: t });
      layers[0].fire('tileload', { tile: t });
      const pending = { src: tile(2) };
      layers[0].fire('tileloadstart', { tile: pending });
      map.fire('unload');
      await flush();
      vi.advanceTimersByTime(10000);
      expect(layers.length).toBe(1);
    });
  });

  it('wires image tile load and error monitoring into the mini map', () => {
    const mini = readFileSync('components/listingDetail/LocationMiniMap.tsx', 'utf8');
    expect(mini).toContain('<MapTileImage');
    const image = readFileSync('components/maps/MapTileImage.tsx', 'utf8');
    expect(image).toContain('useMapboxImageTile(uri)');
    expect(image).toContain('onLoad={events.onLoad}');
    expect(image).toContain('onError={events.onError}');
  });
});
