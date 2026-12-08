// Pure helpers for listing-walkscore (no network, no AI). Shared with vitest.

export type ListingLocation = {
  address?: string | null;
  city?: string | null;
  state?: string | null;
  zip_code?: string | null;
  coordinates?: any;
};

export type WalkScoreMeta = {
  cacheKey?: string | null;
  fetchedAt?: string | null;
  attemptedAt?: string | null;
  status?: number | null;
  wsLink?: string | null;
  logoUrl?: string | null;
  helpLink?: string | null;
};

const norm = (s: unknown) => String(s ?? '').trim().toLowerCase().replace(/[.,]/g, '').replace(/\s+/g, ' ');

export function listingLatLng(l: ListingLocation): { lat: number; lng: number } | null {
  const c = l.coordinates || {};
  const lat = Number(c.lat ?? c.latitude);
  const lng = Number(c.lng ?? c.longitude);
  if (Number.isFinite(lat) && Number.isFinite(lng) && !(lat === 0 && lng === 0)) return { lat, lng };
  return null;
}

/** Identifies the address a score was fetched for. Scores are reused while this key is unchanged. */
export function walkScoreCacheKey(l: ListingLocation): string {
  const p = listingLatLng(l);
  return [
    norm(l.address), norm(l.city), norm(l.state), norm(l.zip_code),
    p ? p.lat.toFixed(5) : '', p ? p.lng.toFixed(5) : '',
  ].join('|');
}

export function walkScoreAddressString(l: ListingLocation): string {
  return [l.address, l.city, l.state, l.zip_code].map((s) => String(s ?? '').trim()).filter(Boolean).join(', ');
}

export type CacheDecision = 'cached' | 'fetch' | 'cooldown';

/**
 * cached   : scores already saved for this exact address -> no Walk Score call.
 * cooldown : the last call for this address did not give a score (e.g. still being calculated, quota) and was recent -> no call.
 * fetch    : call Walk Score.
 */
export function decideCache(
  l: ListingLocation,
  scores: { walk_score?: number | null; transit_score?: number | null },
  meta: WalkScoreMeta | null | undefined,
  now: number = Date.now(),
  cooldownMs: number = 6 * 60 * 60 * 1000,
): CacheDecision {
  const key = walkScoreCacheKey(l);
  if (!meta || meta.cacheKey !== key) return 'fetch';
  if (scores.walk_score != null || scores.transit_score != null) return 'cached';
  const t = meta.attemptedAt ? Date.parse(meta.attemptedAt) : NaN;
  if (Number.isFinite(t) && now - t < cooldownMs) return 'cooldown';
  return 'fetch';
}

export type ParsedWalkScore = {
  status: number | null;
  walk: number | null;
  walkLabel: string | null;
  transit: number | null;
  transitLabel: string | null;
  wsLink: string | null;
  logoUrl: string | null;
  helpLink: string | null;
};

const intOrNull = (v: unknown): number | null => {
  const n = Number(v);
  return v !== null && v !== undefined && v !== '' && Number.isFinite(n) ? Math.round(n) : null;
};
const httpsOrNull = (v: unknown): string | null => {
  if (typeof v !== 'string') return null;
  try { const u = new URL(v); return u.protocol === 'https:' ? u.toString() : null; } catch { return null; }
};

export function parseWalkScoreResponse(data: any): ParsedWalkScore {
  const status = intOrNull(data?.status);
  const ok = status === 1;
  return {
    status,
    walk: ok ? intOrNull(data?.walkscore) : null,
    walkLabel: ok && typeof data?.description === 'string' ? data.description : null,
    transit: ok ? intOrNull(data?.transit?.score) : null,
    transitLabel: ok && typeof data?.transit?.description === 'string' ? data.transit.description : null,
    wsLink: httpsOrNull(data?.ws_link),
    logoUrl: httpsOrNull(data?.logo_url),
    helpLink: httpsOrNull(data?.help_link),
  };
}

export function statusMessage(status: number | null): string {
  switch (status) {
    case 1: return 'ok';
    case 2: return 'score_being_calculated';
    case 30: return 'invalid_coordinates';
    case 31: return 'walkscore_internal_error';
    case 40: return 'walkscore_key_invalid';
    case 41: return 'walkscore_daily_quota_exceeded';
    case 42: return 'walkscore_ip_blocked';
    default: return 'walkscore_unknown_status';
  }
}
