import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createClient } from '@supabase/supabase-js';
import { renderToStaticMarkup } from 'react-dom/server';

const h = vi.hoisted(() => ({
  active: false, cursor: 0, slots: [] as any[], effects: [] as Array<() => void>, cleanups: [] as Array<() => void>,
  db: null as any, row: null as any, writes: [] as any[], fail: false, places: [] as any[], area: 0,
}));

vi.mock('react', async (importOriginal) => {
  const actual: any = await importOriginal();
  const slot = (init: () => any) => {
    const i = h.cursor++;
    if (!(i in h.slots)) h.slots[i] = init();
    return i;
  };
  const hooks = {
    useState: (init: any) => {
      if (!h.active) return actual.useState(init);
      const i = slot(() => typeof init === 'function' ? init() : init);
      return [h.slots[i], (v: any) => { h.slots[i] = typeof v === 'function' ? v(h.slots[i]) : v; }];
    },
    useRef: (init: any) => h.active ? h.slots[slot(() => ({ current: init }))] : actual.useRef(init),
    useMemo: (fn: any, deps: any) => h.active ? fn() : actual.useMemo(fn, deps),
    useEffect: (fn: any, deps: any) => {
      if (!h.active) return actual.useEffect(fn, deps);
      const i = h.cursor++;
      if (!(i in h.slots)) {
        h.slots[i] = true;
        h.effects.push(() => { const c = fn(); if (typeof c === 'function') h.cleanups.push(c); });
      }
    },
  };
  return { ...actual, ...hooks, default: { ...actual.default, ...hooks } };
});
vi.mock('react-native-svg', () => import('./mocks/svg'));
vi.mock('@expo/vector-icons', () => import('./mocks/vectorIcons'));
vi.mock('../services/citiBikeService', () => ({ fetchLiveCitiBike: vi.fn() }));
vi.mock('../utils/spotlightPlacesLookup', () => ({ lookupSpotlightPlaces: async () => ({ places: h.places, complete: false }) }));
vi.mock('../utils/areaSpotlight', async (importOriginal) => ({
  ...(await importOriginal<any>()),
  rankSpotlightPlaces: (_origin: any, places: any[]) => places,
}));
vi.mock('../lib/supabase', () => ({
  supabase: {
    from: (...a: any[]) => h.db.from(...a),
    rpc: (...a: any[]) => h.db.rpc(...a),
  },
}));

import { HostAreaSpotlightEditor } from '../components/listingDetail/HostAreaSpotlightEditor';
import { AreaSpotlightCard, AreaSpotlightView } from '../components/listingDetail/AreaSpotlightCard';
import { fetchHostSpotlight, fetchPublicSpotlight } from '../services/areaSpotlightService';
import { buildAreaSpotlight, type SpotlightPoi } from '../utils/areaSpotlight';

const firstPlaces: SpotlightPoi[] = [
  { category: 'parks', name: 'McCarren Park', street: null, walkMin: 7 },
  { category: 'groceries', name: 'Key Food', street: null, walkMin: 5 },
];
const laterPlaces: SpotlightPoi[] = [
  { category: 'parks', name: 'Prospect Park', street: null, walkMin: 9 },
  { category: 'groceries', name: 'Food Bazaar', street: null, walkMin: 6 },
];
const custom = 'There are shops and a park near this listing.';
const based = 'Overview based on nearby places and transit';
const edited = 'Overview edited by the host';
let listing: any;
let kind: 'editor' | 'card' = 'editor';
let tree: any;

const flush = async () => { for (let i = 0; i < 12; i++) await new Promise((r) => setTimeout(r, 0)); };
function render(): any {
  h.active = true;
  h.cursor = 0;
  try {
    tree = kind === 'card' ? AreaSpotlightCard({ listing }) : HostAreaSpotlightEditor({ listing });
  } finally { h.active = false; }
  return tree;
}
function unmount() {
  h.cleanups.splice(0).forEach((c) => c());
  h.cursor = 0; h.slots = []; h.effects = []; tree = null;
}
async function mount(next: 'editor' | 'card' = 'editor') {
  unmount();
  kind = next;
  render();
  h.effects.splice(0).forEach((e) => e());
  await flush();
  render();
  h.effects.splice(0).forEach((e) => e());
  await flush();
  return render();
}
function all(node: any): any[] {
  if (Array.isArray(node)) return node.flatMap(all);
  if (!node || typeof node !== 'object') return [];
  return [node, ...all(node.props?.children)];
}
function get(id: string): any {
  const n = all(render()).find((x) => x.props?.testID === id);
  if (!n) throw new Error('Missing ' + id);
  return n;
}
function press(id: string) { return get(id).props.onPress(); }
function type(id: string, text: string) { get(id).props.onChangeText(text); }
async function editAndSave(text?: string) {
  press('edit-pi-draft');
  if (text !== undefined) type('pi-draft-input', text);
  await press('save-note');
}
function json(data: any, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
}

beforeEach(() => {
  h.cleanups = []; h.cursor = 0; h.slots = []; h.effects = [];
  h.row = null; h.writes = []; h.fail = false; h.places = firstPlaces;
  listing = { id: 'l1', neighborhood: 'Williamsburg', city: 'Brooklyn', lat: 40.7172, lng: -73.9576,
    transitInfo: { stops: [{ name: 'Bedford Ave', lines: ['L'], walkMinutes: 4, type: 'subway' }] } };
  // Real Supabase client with an in-memory transport: checks the serialized request without any network.
  h.db = createClient('https://spotlight.test', 'test-anon-key', {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: {
      fetch: async (input: any, init?: any) => {
        const url = String(typeof input === 'string' ? input : input.url ?? input);
        const method = (init?.method || 'GET').toUpperCase();
        if (url.includes('/rpc/get_listing_area_spotlight')) {
          return json(h.row?.status === 'hidden' ? { status: 'hidden' } : h.row);
        }
        if (!url.includes('/rest/v1/listing_area_spotlights')) throw new Error('Unexpected request ' + url);
        if (method === 'POST') {
          const body = JSON.parse(String(init.body));
          h.writes.push({ body, url, prefer: new Headers(init.headers).get('Prefer') });
          if (h.fail) return json({ code: 'XX000', message: 'failed' }, 500);
          // An upsert replaces every column present in the request, including explicit nulls.
          h.row = { ...(h.row || {}), ...body };
          return json(h.row);
        }
        return json(h.row ? [h.row] : []);
      },
    },
  });
});
afterEach(() => { unmount(); });

const template = () => buildAreaSpotlight(listing, h.places).writeup;
const lastWrite = () => h.writes[h.writes.length - 1].body;
async function listingHtml() {
  const pub = await fetchPublicSpotlight(listing.id);
  return renderToStaticMarkup(<AreaSpotlightView spotlight={buildAreaSpotlight(listing, h.places, pub)} expanded={false} onExpandedChange={() => {}} />);
}
async function expectGenerated() {
  const html = await listingHtml();
  expect(html).toContain(based);
  expect(html).not.toContain(edited);
  const pub = await fetchPublicSpotlight(listing.id);
  expect((await fetchHostSpotlight(listing.id))?.writeup).toBeNull();
  expect(pub?.writeup).toBeNull();
  expect(buildAreaSpotlight(listing, h.places, pub).writeup).toBe(template());
}

describe('saving the host Area Spotlight description', () => {
  it('stores null when Edit is opened and saved unchanged, and follows later places', async () => {
    await mount();
    const original = template();
    await editAndSave();
    expect(h.writes).toHaveLength(1);
    expect(lastWrite()).toHaveProperty('writeup', null);
    expect(h.row.writeup).toBeNull();
    expect(h.writes[0].url).toContain('on_conflict=listing_id');
    expect(h.writes[0].prefer).toContain('resolution=merge-duplicates');

    h.places = laterPlaces;
    expect(template()).not.toBe(original);
    await expectGenerated();

    // Reopening the host editor shows the current template too.
    await mount();
    expect(all(render()).some((n) => n.props?.children === template())).toBe(true);
    await press('save-note');
    expect(lastWrite().writeup).toBeNull();
  });

  it('stores a real edit and keeps it after later places change', async () => {
    await mount();
    await editAndSave('  ' + custom + ' \n');
    expect(lastWrite().writeup).toBe(custom);
    h.places = laterPlaces;
    const html = await listingHtml();
    expect(html).toContain(edited);
    expect(html).not.toContain(based);
    const card = await mount('card');
    const view = all(card).find((n) => n.type === AreaSpotlightView);
    expect(view.props.spotlight.writeup).toBe(custom);
    expect(view.props.spotlight.editedByHost).toBe(true);

    await mount();
    await press('save-note');
    expect(lastWrite().writeup).toBe(custom);
    expect(h.row.writeup).toBe(custom);
  });

  it('clears an earlier saved edit when the host restores the template, saving the other fields too', async () => {
    h.row = { listing_id: 'l1', status: 'published', neighborhood_label: 'Williamsburg', writeup: custom,
      host_note: 'Old note', host_note_visible: true, development: 'Renovated building', pois: [], host_edited_at: '2026-12-29T12:00:00Z' };
    await mount();
    await editAndSave(template());
    expect(lastWrite()).toHaveProperty('writeup', null);
    expect(h.row.writeup).toBeNull();

    h.places = laterPlaces;
    await mount();
    await editAndSave(custom);
    expect(h.row.writeup).toBe(custom);

    press('edit-pi-draft');
    type('pi-draft-input', '  ' + template().replace(/ /g, '  ') + '\n');
    type('note-textarea', '  Love the   farmers market. ');
    press('preview-toggle');
    await press('save-note');
    expect(lastWrite()).toMatchObject({
      listing_id: 'l1', status: 'hidden', neighborhood_label: 'Williamsburg', writeup: null,
      host_note: 'Love the farmers market.', host_note_visible: true,
      pois: laterPlaces.map((p) => ({ category: p.category, name: p.name, street: p.street, walkMin: p.walkMin })),
    });
    expect(typeof lastWrite().host_edited_at).toBe('string');
    expect(h.row).toMatchObject({ writeup: null, status: 'hidden', host_note: 'Love the farmers market.', development: 'Renovated building' });
    expect(await fetchPublicSpotlight('l1')).toMatchObject({ status: 'hidden' });

    press('preview-toggle');
    await press('save-note');
    expect(h.row).toMatchObject({ writeup: null, status: 'published', host_note: 'Love the farmers market.', host_note_visible: true });
    await expectGenerated();
    expect((await fetchPublicSpotlight('l1'))?.hostNote).toBe('Love the farmers market.');
    const card = await mount('card');
    const view = all(card).find((n) => n.type === AreaSpotlightView);
    expect(view.props.spotlight).toMatchObject({ writeup: template(), editedByHost: false, hostNote: 'Love the farmers market.' });

    await mount();
    type('note-textarea', '');
    await press('save-note');
    expect(h.row).toMatchObject({ writeup: null, host_note: null, host_note_visible: false });
  });

  it('keeps the saved edit if clearing it fails', async () => {
    await mount();
    await editAndSave(custom);
    h.fail = true;
    await editAndSave(template());
    expect(h.row.writeup).toBe(custom);
    expect(get('pi-draft-input').props.value).toBe(template());
    expect(get('note-error')).toBeTruthy();
  });
});
