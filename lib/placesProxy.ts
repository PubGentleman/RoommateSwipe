import { supabase } from './supabase';
import { nycFirst, isNycSuggestionText } from '../utils/nycAddress';

/**
 * Google Places through the server-side `places-proxy` Edge Function, which holds the Google key as a Supabase secret
 * (GOOGLE_MAPS_API_KEY). The key never goes into the app or website bundle. The function needs a signed-in user
 * (verify_jwt); for signed-out visitors every call returns [] / null and callers fall back to their old behaviour.
 *
 * Places usage: one Autocomplete request per (debounced) keystroke burst, one Details request per chosen suggestion.
 */

export type PlaceSuggestion = {
  placeId: string;
  description: string;
  mainText: string;
  secondaryText: string;
};

export type PlaceDetails = {
  street: string;
  neighborhood: string;
  city: string;
  state: string;
  zip: string;
  lat: number | null;
  lng: number | null;
};

async function callProxy(body: Record<string, unknown>): Promise<any | null> {
  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) return null;
    const { data, error } = await supabase.functions.invoke('places-proxy', { body });
    if (error || !data) return null;
    return data;
  } catch {
    return null;
  }
}

export async function placesAutocomplete(input: string, opts?: { region?: 'nyc' }): Promise<PlaceSuggestion[]> {
  const list = await placesAutocompleteRaw(input, opts);
  return opts?.region === 'nyc' ? nycFirst(list.filter(isNycSuggestionText)) : list;
}

async function placesAutocompleteRaw(input: string, opts?: { region?: 'nyc' }): Promise<PlaceSuggestion[]> {
  const q = (input || '').trim();
  if (q.length < 3) return [];
  // fixes-1215b: region 'nyc' = street addresses inside New York City only (listing wizard). An older proxy ignores it.
  const data = await callProxy(opts?.region ? { action: 'autocomplete', input: q, region: opts.region } : { action: 'autocomplete', input: q });
  if (!data || data.status !== 'OK' || !Array.isArray(data.predictions)) return [];
  return data.predictions
    .filter((p: any) => p && typeof p.place_id === 'string')
    .slice(0, 5)
    .map((p: any) => ({
      placeId: p.place_id,
      description: String(p.description || ''),
      mainText: String(p.structured_formatting?.main_text || p.description || ''),
      secondaryText: String(p.structured_formatting?.secondary_text || ''),
    }));
}

export function parsePlaceDetails(result: any): PlaceDetails | null {
  if (!result) return null;
  const comps: any[] = Array.isArray(result.address_components) ? result.address_components : [];
  const get = (type: string, short = false) => {
    const c = comps.find((x) => Array.isArray(x?.types) && x.types.includes(type));
    return c ? String((short ? c.short_name : c.long_name) || '') : '';
  };
  const street = [get('street_number'), get('route')].filter(Boolean).join(' ');
  // NYC boroughs: locality is empty and the borough is sublocality_level_1; administrative_area_level_2 is the county, never the city.
  const city = get('locality') || get('sublocality_level_1') || get('sublocality') || get('postal_town') || '';
  const loc = result.geometry?.location;
  const lat = loc ? Number(loc.lat) : NaN;
  const lng = loc ? Number(loc.lng) : NaN;
  return {
    street,
    neighborhood: get('neighborhood'),
    city,
    state: get('administrative_area_level_1', true),
    zip: get('postal_code'),
    lat: Number.isFinite(lat) ? lat : null,
    lng: Number.isFinite(lng) ? lng : null,
  };
}

export async function placeDetails(placeId: string): Promise<PlaceDetails | null> {
  if (!placeId) return null;
  const data = await callProxy({ action: 'details', place_id: placeId });
  if (!data || data.status !== 'OK') return null;
  return parsePlaceDetails(data.result);
}
