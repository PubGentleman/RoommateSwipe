import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const GOOGLE_KEY = Deno.env.get('GOOGLE_MAPS_API_KEY') || '';
const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!;

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Content-Type': 'application/json',
};

// rough-edges-1222: keep only suggestions inside the NYC 5 boroughs (Manhattan, Brooklyn, Queens, Bronx, Staten Island).
// Same ZIP ranges as public.is_nyc_zip / utils/nycAddress.ts isNycZip. Google's NYC bias circle also covers NJ and Long Island.
const NYC_BOROUGHS = new Set(['new york', 'manhattan', 'brooklyn', 'queens', 'bronx', 'the bronx', 'staten island']);
function isNycZip(zip: string): boolean {
  if (!/^[0-9]{5}(-[0-9]{4})?$/.test(zip)) return false;
  const n = parseInt(zip.slice(0, 5), 10);
  return (n >= 10001 && n <= 10299) || (n >= 10301 && n <= 10314) || (n >= 10451 && n <= 10475)
    || n === 11004 || n === 11005 || (n >= 11101 && n <= 11120) || (n >= 11201 && n <= 11256)
    || (n >= 11351 && n <= 11499) || (n >= 11690 && n <= 11697);
}
async function isNycPrediction(p: any): Promise<boolean> {
  const desc = String(p?.description || '');
  // Fast reject: another state in the description (e.g. "..., Jersey City, NJ, USA").
  const m = desc.match(/, ([A-Z]{2}), USA$/);
  if (m && m[1] !== 'NY') return false;
  try {
    const r = await fetch('https://maps.googleapis.com/maps/api/place/details/json?place_id=' + encodeURIComponent(p.place_id) + '&fields=address_components&key=' + GOOGLE_KEY);
    const d = await r.json();
    const comps: any[] = d?.result?.address_components || [];
    const get = (t: string, short = false) => {
      const c = comps.find((x) => Array.isArray(x?.types) && x.types.includes(t));
      return c ? String((short ? c.short_name : c.long_name) || '') : '';
    };
    if (!comps.length) return false;
    const state = get('administrative_area_level_1', true).toUpperCase();
    if (state && state !== 'NY') return false;
    const zip = get('postal_code');
    if (zip) return isNycZip(zip);
    const city = (get('locality') || get('sublocality_level_1') || get('sublocality')).toLowerCase();
    return NYC_BOROUGHS.has(city);
  } catch {
    return false;
  }
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  const authHeader = req.headers.get('Authorization');
  if (!authHeader) {
    return new Response(
      JSON.stringify({ status: 'ERROR', error_message: 'Missing authorization header' }),
      { headers: corsHeaders, status: 401 }
    );
  }

  const token = authHeader.replace('Bearer ', '');
  const supabaseAuth = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  const { data: { user }, error: authError } = await supabaseAuth.auth.getUser(token);
  if (authError || !user) {
    return new Response(
      JSON.stringify({ status: 'ERROR', error_message: 'Unauthorized' }),
      { headers: corsHeaders, status: 401 }
    );
  }

  let action = 'autocomplete';
  let input = '';
  let placeId = '';
  let region = '';

  if (req.method === 'POST') {
    try {
      const body = await req.json();
      action = body.action || 'autocomplete';
      input = body.input || '';
      placeId = body.place_id || '';
      region = typeof body.region === 'string' ? body.region : '';
    } catch {
      // fallback to URL params
    }
  }

  if (!input && !placeId) {
    const url = new URL(req.url);
    action = url.searchParams.get('action') || action;
    input = url.searchParams.get('input') || input;
    placeId = url.searchParams.get('place_id') || placeId;
  }

  if (!GOOGLE_KEY) {
    return new Response(
      JSON.stringify({ status: 'ERROR', error_message: 'Google Maps API key not configured' }),
      { headers: corsHeaders, status: 500 }
    );
  }

  let googleUrl: string;

  if (action === 'details' && placeId) {
    googleUrl = `https://maps.googleapis.com/maps/api/place/details/json?place_id=${encodeURIComponent(placeId)}&fields=address_components,geometry&key=${GOOGLE_KEY}`;
  } else {
    // fixes-1215b: region=nyc (listing wizard) = street addresses inside New York City only (40 km around City Hall, strict).
    const nyc = region === 'nyc' ? '&types=address&location=40.7128%2C-74.0060&radius=40000&strictbounds=true' : '&types=geocode';
    googleUrl = `https://maps.googleapis.com/maps/api/place/autocomplete/json?input=${encodeURIComponent(input)}${nyc}&components=country:us&key=${GOOGLE_KEY}`;
  }

  try {
    const response = await fetch(googleUrl);
    const data = await response.json();
    if (action !== 'details' && region === 'nyc' && Array.isArray(data?.predictions)) {
      const keep = await Promise.all(data.predictions.map((p: any) => (p && typeof p.place_id === 'string' ? isNycPrediction(p) : Promise.resolve(false))));
      data.predictions = data.predictions.filter((_: any, i: number) => keep[i]);
      if (data.predictions.length === 0 && data.status === 'OK') data.status = 'ZERO_RESULTS';
    }
    return new Response(JSON.stringify(data), { headers: corsHeaders });
  } catch (error) {
    return new Response(
      JSON.stringify({ status: 'ERROR', error_message: String(error) }),
      { headers: corsHeaders, status: 500 }
    );
  }
});
