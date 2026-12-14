// listing-walkscore (Dec 7 2026): saves Walk Score(R) and Transit Score(R) on a listing.
// NO AI. The only outside call is the free Walk Score API (api.walkscore.com), using the edge-function secret WALKSCORE_API_KEY.
// Results are cached on the listing (walk_score, transit_score, labels, walkscore_meta). Walk Score is called again only when the
// listing's address/coordinates changed (the cache key no longer matches) or the last attempt for this address gave no score and is old.
//
// Body:
//   { listingId: string }                 host of the listing (or service role)
//   { backfill: true, limit?: number }    service role only: every listing with no saved score for its current address
//   { probe: true }                       anyone with the public anon key: report whether the key is set (never the value), no Walk Score call
// Responses never contain the key.
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import {
  decideCache, listingLatLng, parseWalkScoreResponse, statusMessage, walkScoreAddressString, walkScoreCacheKey,
  type WalkScoreMeta,
} from './logic.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Content-Type': 'application/json',
};

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: corsHeaders });

const LISTING_COLS = 'id, host_id, host_profile_id, address, city, state, zip_code, coordinates, walk_score, walk_score_label, transit_score, transit_score_label, walkscore_meta';

function jwtRole(token: string): string | null {
  try {
    const part = token.split('.')[1];
    if (!part) return null;
    const b64 = part.replace(/-/g, '+').replace(/_/g, '/');
    const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    return JSON.parse(atob(padded))?.role ?? null;
  } catch {
    return null;
  }
}

async function fetchWalkScore(key: string, address: string, lat: number, lng: number) {
  const url = new URL('https://api.walkscore.com/score');
  url.searchParams.set('format', 'json');
  url.searchParams.set('address', address);
  url.searchParams.set('lat', String(lat));
  url.searchParams.set('lon', String(lng));
  url.searchParams.set('transit', '1');
  url.searchParams.set('bike', '1');
  url.searchParams.set('wsapikey', key);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(url.toString(), { signal: controller.signal });
    let data: any = null;
    try { data = await res.json(); } catch { data = null; }
    return { httpStatus: res.status, data };
  } finally {
    clearTimeout(timer);
  }
}

async function processListing(admin: any, listing: any, key: string) {
  const meta: WalkScoreMeta | null = listing.walkscore_meta && typeof listing.walkscore_meta === 'object' ? listing.walkscore_meta : null;
  const decision = decideCache(listing, listing, meta);
  const base = {
    listingId: listing.id,
    walkScore: listing.walk_score ?? null,
    walkScoreLabel: listing.walk_score_label ?? null,
    transitScore: listing.transit_score ?? null,
    transitScoreLabel: listing.transit_score_label ?? null,
  };
  if (decision === 'cached') return { ...base, result: 'cached' };
  if (decision === 'cooldown') return { ...base, result: 'recent_attempt_no_score', status: statusMessage(meta?.status ?? null) };

  const point = listingLatLng(listing);
  const address = walkScoreAddressString(listing);
  if (!point) return { ...base, result: 'no_coordinates' };
  if (!address) return { ...base, result: 'no_address' };

  let fetched;
  try {
    fetched = await fetchWalkScore(key, address, point.lat, point.lng);
  } catch (_e) {
    return { ...base, result: 'walkscore_unreachable' };
  }
  const parsed = parseWalkScoreResponse(fetched.data);
  const nowIso = new Date().toISOString();
  const cacheKey = walkScoreCacheKey(listing);

  if (parsed.status === 1 && (parsed.walk != null || parsed.transit != null)) {
    const newMeta: WalkScoreMeta = {
      cacheKey,
      fetchedAt: nowIso,
      attemptedAt: nowIso,
      status: 1,
      wsLink: parsed.wsLink,
      logoUrl: parsed.logoUrl,
      helpLink: parsed.helpLink,
    };
    const { error } = await admin.from('listings').update({
      walk_score: parsed.walk,
      walk_score_label: parsed.walkLabel,
      transit_score: parsed.transit,
      transit_score_label: parsed.transitLabel,
      walkscore_meta: newMeta,
    }).eq('id', listing.id);
    if (error) return { ...base, result: 'save_failed', error: error.message };
    return {
      listingId: listing.id,
      result: 'saved',
      walkScore: parsed.walk,
      walkScoreLabel: parsed.walkLabel,
      transitScore: parsed.transit,
      transitScoreLabel: parsed.transitLabel,
      bikeScoreFromApi: fetched.data?.bike?.score ?? null,
      bikeSaved: false,
    };
  }

  // No score (being calculated, invalid key, quota, ...). Record the attempt for this address so we do not burn the daily quota.
  const attemptMeta: WalkScoreMeta = { ...(meta || {}), cacheKey, attemptedAt: nowIso, status: parsed.status };
  await admin.from('listings').update({ walkscore_meta: attemptMeta }).eq('id', listing.id);
  return { ...base, result: statusMessage(parsed.status), walkScoreStatus: parsed.status, httpStatus: fetched.httpStatus };
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);

  const key = (Deno.env.get('WALKSCORE_API_KEY') || '').trim();
  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') || '';

  let body: any = {};
  try { body = await req.json(); } catch { body = {}; }

  // Key check only (no Walk Score call, no database access). Open to the public anon key so it can be checked without a login.
  // Returns only whether the secret is set, never its value.
  if (body?.probe === true) {
    return json({ keySet: key.length > 0, aiUsed: false });
  }

  const authHeader = req.headers.get('Authorization') || '';
  const token = authHeader.replace(/^Bearer\s+/i, '').trim();
  if (!token) return json({ error: 'Unauthorized' }, 401);
  let isService = (!!serviceKey && token === serviceKey) || jwtRole(token) === 'service_role';

  // One-time backfill from the database (pg_net with the public anon key): a random token whose SHA-256 hash is stored in
  // private.walkscore_backfill_token (expires). Only unlocks backfill.
  let tokenBackfill = false;
  if (!isService && body?.backfill === true && typeof body?.backfillToken === 'string' && body.backfillToken.length >= 32) {
    const admin0 = createClient(supabaseUrl, serviceKey);
    const { data: ok } = await admin0.rpc('walkscore_backfill_token_valid', { p_token: body.backfillToken });
    if (ok === true) { isService = true; tokenBackfill = true; }
  }

  let userId: string | null = null;
  if (!isService) {
    const authClient = createClient(supabaseUrl, anonKey);
    const { data: { user }, error } = await authClient.auth.getUser(token);
    if (error || !user) return json({ error: 'Unauthorized' }, 401);
    userId = user.id;
  }

  if (!key) {
    return json({ keySet: false, result: 'key_not_set', message: 'Walk Score key not set (edge-function secret WALKSCORE_API_KEY). Nothing was fetched or saved.' });
  }

  const admin = createClient(supabaseUrl, serviceKey);

  if (body?.backfill === true) {
    if (!isService) return json({ error: 'Forbidden' }, 403);
    const limit = Math.min(Math.max(Number(body.limit) || 25, 1), 100);
    const { data: rows, error } = await admin.from('listings').select(LISTING_COLS).order('created_at', { ascending: true }).limit(500);
    if (error) return json({ error: error.message }, 500);
    const todo = (rows || []).filter((l: any) => decideCache(l, l, l.walkscore_meta) === 'fetch').slice(0, limit);
    const results = [];
    for (const l of todo) results.push(await processListing(admin, l, key));
    return json({ keySet: true, checked: (rows || []).length, processed: results.length, results });
  }

  const listingId = typeof body?.listingId === 'string' ? body.listingId : '';
  if (!/^[0-9a-f-]{36}$/i.test(listingId)) return json({ error: 'listingId required' }, 400);

  const { data: listing, error } = await admin.from('listings').select(LISTING_COLS).eq('id', listingId).maybeSingle();
  if (error) return json({ error: error.message }, 500);
  if (!listing) return json({ error: 'Listing not found' }, 404);
  if (!isService && listing.host_id !== userId && listing.host_profile_id !== userId) return json({ error: 'Forbidden' }, 403);

  const result = await processListing(admin, listing, key);
  return json({ keySet: true, ...result });
});
