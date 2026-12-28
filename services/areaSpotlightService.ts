/**
 * Area Spotlight data: real nearby places (OpenStreetMap via Photon, Overpass fallback) and the host's saved spotlight (listing_area_spotlights).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../lib/supabase';
import { lookupSpotlightPlaces } from '../utils/spotlightPlacesLookup';
import {
  HOST_NOTE_MAX, WRITEUP_MAX, clampHostNote, cleanSpotlightText, parseStoredSpotlight, rankSpotlightPlaces, spotlightCopyProblem,
  type GeoPoint, type SpotlightPoi, type StoredSpotlight,
} from '../utils/areaSpotlight';

const placeCache = new Map<string, Promise<SpotlightPoi[]>>();

export function fetchSpotlightPlaces(origin: GeoPoint | null | undefined): Promise<SpotlightPoi[]> {
  if (!origin || !Number.isFinite(origin.lat) || !Number.isFinite(origin.lng)) return Promise.resolve([]);
  const key = origin.lat.toFixed(3) + ',' + origin.lng.toFixed(3);
  const hit = placeCache.get(key);
  if (hit) return hit;
  const p = (async () => {
    const storeKey = 'rhome.areaSpotlight.v1.' + key;
    try {
      const raw = await AsyncStorage.getItem(storeKey);
      const hit = raw ? JSON.parse(raw) : null;
      if (hit && Date.now() - hit.at < 7 * 24 * 3600 * 1000 && Array.isArray(hit.places) && hit.places.length) return hit.places as SpotlightPoi[];
    } catch { /* no cache */ }
    const found = await lookupSpotlightPlaces(origin);
    const places = rankSpotlightPlaces(origin, found.places);
    if (!found.complete) placeCache.delete(key);
    else if (places.length) AsyncStorage.setItem(storeKey, JSON.stringify({ at: Date.now(), places })).catch(() => {});
    return places;
  })();
  placeCache.set(key, p);
  return p;
}

export function isMissingSpotlightStore(err: any): boolean {
  const code = String(err?.code || '');
  return ['42P01', '42883', 'PGRST202', 'PGRST205'].includes(code) || /listing_area_spotlight|get_listing_area_spotlight/i.test(String(err?.message || '')) && /not find|does not exist/i.test(String(err?.message || ''));
}

/** Renter view: hidden spotlights come back as { status: 'hidden' } only. */
export async function fetchPublicSpotlight(listingId: string): Promise<StoredSpotlight | null> {
  if (!listingId) return null;
  try {
    const { data, error } = await supabase.rpc('get_listing_area_spotlight', { p_listing_id: listingId });
    if (error) return null;
    return parseStoredSpotlight(Array.isArray(data) ? data[0] : data);
  } catch { return null; }
}

/** Host view: the host's own full row. */
export async function fetchHostSpotlight(listingId: string): Promise<StoredSpotlight | null> {
  if (!listingId) return null;
  try {
    const { data, error } = await supabase.from('listing_area_spotlights').select('*').eq('listing_id', listingId).maybeSingle();
    if (error) return null;
    return parseStoredSpotlight(data);
  } catch { return null; }
}

export interface SaveSpotlightInput {
  listingId: string;
  visible: boolean;
  neighborhoodLabel: string;
  writeup: string | null;
  hostNote: string;
  pois: SpotlightPoi[];
}

export async function saveHostSpotlight(input: SaveSpotlightInput): Promise<{ ok: true; saved: StoredSpotlight } | { ok: false; message: string }> {
  const note = clampHostNote(cleanSpotlightText(input.hostNote, HOST_NOTE_MAX));
  const writeup = input.writeup ? cleanSpotlightText(input.writeup, WRITEUP_MAX) : '';
  const problem = spotlightCopyProblem(note) || spotlightCopyProblem(writeup);
  if (problem) return { ok: false, message: problem };
  const row = {
    listing_id: input.listingId,
    status: input.visible ? 'published' : 'hidden',
    neighborhood_label: input.neighborhoodLabel.slice(0, 80) || null,
    writeup: writeup || null,
    host_note: note || null,
    host_note_visible: !!note,
    pois: input.pois.filter((p) => p.category !== 'transit').slice(0, 12).map((p) => ({ category: p.category, name: p.name, street: p.street ?? null, walkMin: p.walkMin, lat: p.lat, lng: p.lng })),
    host_edited_at: new Date().toISOString(),
  };
  try {
    const { data, error } = await supabase.from('listing_area_spotlights').upsert(row, { onConflict: 'listing_id' }).select().single();
    if (error) return { ok: false, message: isMissingSpotlightStore(error) ? 'Saving your Area Spotlight is not available yet. Please try again later.' : 'Could not save your neighborhood note. Please try again.' };
    const saved = parseStoredSpotlight(data) ?? parseStoredSpotlight(row)!;
    return { ok: true, saved };
  } catch {
    return { ok: false, message: 'Could not save your neighborhood note. Please try again.' };
  }
}

export interface PriceHistoryRow { rent: number; changedAt: string }

export async function fetchPriceHistory(listingId: string): Promise<PriceHistoryRow[]> {
  if (!listingId) return [];
  try {
    const { data, error } = await supabase.from('listing_price_history').select('rent,changed_at').eq('listing_id', listingId).order('changed_at', { ascending: false }).limit(8);
    if (error || !Array.isArray(data)) return [];
    return data.filter((r: any) => Number(r?.rent) > 0 && r?.changed_at).map((r: any) => ({ rent: Number(r.rent), changedAt: String(r.changed_at) }));
  } catch { return []; }
}
