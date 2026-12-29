import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'fs';
import {
  checkMapboxTile, currentTileProvider, leafletTileLayerSnippet, mapboxTileTemplate, markMapboxUnavailable,
  probeMapbox, resetTileProviderForTests, shouldFallbackForStatus,
} from '../utils/mapTiles';
import { tilesForView } from '../utils/locationMiniMap';

const view = { center: { lat: 40.7145, lng: -73.9425 }, zoom: 15, width: 360, height: 220 };

describe('CTO-221 Mapbox tiles with OpenStreetMap fallback', () => {
  const prev = process.env.EXPO_PUBLIC_MAPBOX_TOKEN;
  beforeEach(() => { resetTileProviderForTests(); process.env.EXPO_PUBLIC_MAPBOX_TOKEN = 'pk.test-token'; });
  afterEach(() => { resetTileProviderForTests(); if (prev === undefined) delete process.env.EXPO_PUBLIC_MAPBOX_TOKEN; else process.env.EXPO_PUBLIC_MAPBOX_TOKEN = prev; });

  it('uses Mapbox 256px light-v11 tiles when a token is configured', () => {
    expect(currentTileProvider()).toBe('mapbox');
    expect(mapboxTileTemplate()).toBe('https://api.mapbox.com/styles/v1/rhomeapp/cax3sn6l7kjrmndag4od21acm/tiles/256/{z}/{x}/{y}@2x?access_token=pk.test-token');
    const tiles = tilesForView(view, (z, x, y) => mapboxTileTemplate().replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y)));
    expect(tiles.length).toBeGreaterThan(0);
    expect(tiles.every((t) => t.url.startsWith('https://api.mapbox.com/styles/v1/rhomeapp/cax3sn6l7kjrmndag4od21acm/tiles/256/15/'))).toBe(true);
  });

  it('falls back to OpenStreetMap tiles when the token is missing', () => {
    delete process.env.EXPO_PUBLIC_MAPBOX_TOKEN;
    expect(currentTileProvider()).toBe('fallback');
    const tiles = tilesForView(view);
    expect(tiles.every((t) => t.url.startsWith('https://tile.openstreetmap.org/'))).toBe(true);
    const html = leafletTileLayerSnippet({ mapVar: '_map', fallbackUrl: 'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png' });
    expect(html).toContain('var TOK=""');
  });

  for (const status of [401, 403, 429]) {
    it(`falls back to OpenStreetMap when a Mapbox tile returns ${status}`, async () => {
      const ok = await probeMapbox(async () => ({ status }));
      expect(ok).toBe(false);
      expect(currentTileProvider()).toBe('fallback');
    });
  }

  it('stays on Mapbox for 200 and falls back on network errors', async () => {
    expect(await probeMapbox(async () => ({ status: 200 }))).toBe(true);
    resetTileProviderForTests();
    const url = (x: number) => mapboxTileTemplate().replace('{z}', '3').replace('{x}', String(x)).replace('{y}', '1');
    expect(await checkMapboxTile(url(1), async () => { throw new Error('offline'); })).toBe(true);
    expect(await checkMapboxTile(url(2), async () => { throw new Error('offline'); })).toBe(false);
    expect(currentTileProvider()).toBe('fallback');
  });

  it('probes Mapbox only once per session', async () => {
    let calls = 0;
    const f = async () => { calls++; return { status: 200 }; };
    await probeMapbox(f);
    await probeMapbox(f);
    expect(calls).toBe(1);
  });

  it('a later tile error switches the session to the fallback', async () => {
    await probeMapbox(async () => ({ status: 200 }));
    markMapboxUnavailable('HTTP 429');
    expect(currentTileProvider()).toBe('fallback');
  });

  it('every map surface wires Mapbox with the previous tiles as fallback', () => {
    const web = readFileSync('components/web/WebGoogleMap.tsx', 'utf8');
    expect(web).toContain('mapboxTileTemplate()');
    expect(web).toContain('OSM_TILE_URL');
    expect(web).toContain('MAPBOX_ATTRIBUTION_HTML');
    const mini = readFileSync('components/listingDetail/LocationMiniMap.tsx', 'utf8');
    expect(mini).toContain("tileProvider === 'mapbox' ? mapboxTileUrl : osmTileUrl");
    expect(mini).toContain('© Mapbox');
    for (const f of ['components/InteractiveMapView.tsx', 'components/PropertyMapView.tsx']) {
      expect(readFileSync(f, 'utf8')).toContain('leafletTileLayerSnippet(');
    }
    expect(readFileSync('screens/web/WebCreateListingScreen.tsx', 'utf8')).toContain('<ListingMapPreviewTiles');
  });
});
