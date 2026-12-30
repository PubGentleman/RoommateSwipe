/**
 * Places filters: data access for the shared filter model.
 *
 * Server-side path: draft RPCs search_places / count_places (NOT applied to prod yet).
 * Fallback path: when the RPC is missing (PGRST202 / 42883), read the public active listings the
 * caller can already see (same RLS) and apply utils/placesFilters/matcher.ts, which mirrors the SQL.
 * The fallback keeps the UI working before the migration is approved and applied.
 */
import { supabase } from '../lib/supabase';
import { HOST_FILTERS_ENABLED } from '../utils/placesFilters/hostFilters';
import { LISTING_ANON_COLUMNS } from './listingService';
import {
  COUNT_PLACES_RPC,
  SEARCH_PLACES_RPC,
  buildCountPlacesArgs,
  buildSearchPlacesArgs,
  type PlacesQueryOptions,
} from '../utils/placesFilters/query';
import { applyPlacesFiltersClient, countPlacesClient, type PlacesListingRow } from '../utils/placesFilters/matcher';
import type { PlacesFilterState } from '../utils/placesFilters/model';

export type PlacesQuerySource = 'rpc' | 'client_fallback';

export interface PlacesSearchResult {
  rows: PlacesListingRow[];
  total: number;
  source: PlacesQuerySource;
}

export interface PlacesCountResult {
  count: number;
  source: PlacesQuerySource;
}

export function isMissingRpcError(err: any): boolean {
  if (!err) return false;
  const code = String(err.code ?? '');
  const msg = String(err.message ?? '').toLowerCase();
  return code === 'PGRST202' || code === '42883' || msg.includes('could not find the function') || msg.includes('does not exist');
}

let rpcKnownMissing = false;
/** Test helper. */
export function __resetPlacesRpcCache() { rpcKnownMissing = false; }

async function attachHostTypes(rows: PlacesListingRow[]): Promise<PlacesListingRow[]> {
  // users.host_type is readable by signed-in users only; signed-out fallback treats unknown as owner (legacy default).
  const ids = Array.from(new Set(rows.map((r) => (r.host_id as string) || '').filter(Boolean)));
  if (!ids.length) return rows;
  try {
    const { data, error } = await supabase.from('users').select('id, host_type').in('id', ids);
    if (error || !Array.isArray(data)) return rows;
    const map = new Map<string, string | null>(data.map((u: any) => [String(u.id), u.host_type ?? null]));
    return rows.map((r) => ({ ...r, host_type: map.get(String(r.host_id ?? '')) ?? null }));
  } catch {
    return rows;
  }
}

async function fetchVisibleListings(excludeHostId?: string | null): Promise<PlacesListingRow[]> {
  let q = supabase
    .from('listings')
    .select(LISTING_ANON_COLUMNS)
    .eq('is_active', true)
    .eq('is_rented', false)
    .eq('is_paused', false)
    .limit(1000);
  if (excludeHostId) q = q.neq('host_id', excludeHostId);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as PlacesListingRow[];
}

export async function searchPlaces(filters: PlacesFilterState, opts: PlacesQueryOptions = {}): Promise<PlacesSearchResult> {
  if (!rpcKnownMissing) {
    const { data, error } = await supabase.rpc(SEARCH_PLACES_RPC, buildSearchPlacesArgs(filters, opts));
    if (!error && Array.isArray(data)) {
      const rows = (data as any[]).map((r) => (r && typeof r === 'object' && r.listing && typeof r.listing === 'object'
        ? { ...r.listing, nice_score: r.nice_score }
        : r)) as PlacesListingRow[];
      return { rows, total: (data as any[]).length ? Number((data as any[])[0].total_count ?? rows.length) : 0, source: 'rpc' };
    }
    if (error && !isMissingRpcError(error)) throw error;
    rpcKnownMissing = true;
  }
  let rows = await fetchVisibleListings(opts.excludeHostId);
  if (HOST_FILTERS_ENABLED && filters.hostType !== 'any') rows = await attachHostTypes(rows);
  const matched = applyPlacesFiltersClient(rows, filters);
  const offset = Math.max(0, opts.offset ?? 0);
  const limit = Math.max(1, Math.min(opts.limit ?? 50, 200));
  return { rows: matched.slice(offset, offset + limit), total: matched.length, source: 'client_fallback' };
}

export async function countPlaces(filters: PlacesFilterState, opts: PlacesQueryOptions = {}): Promise<PlacesCountResult> {
  if (!rpcKnownMissing) {
    const { data, error } = await supabase.rpc(COUNT_PLACES_RPC, buildCountPlacesArgs(filters, opts));
    if (!error && (typeof data === 'number' || typeof data === 'string')) {
      return { count: Number(data), source: 'rpc' };
    }
    if (error && !isMissingRpcError(error)) throw error;
    rpcKnownMissing = true;
  }
  let rows = await fetchVisibleListings(opts.excludeHostId);
  if (HOST_FILTERS_ENABLED && filters.hostType !== 'any') rows = await attachHostTypes(rows);
  return { count: countPlacesClient(rows, filters), source: 'client_fallback' };
}

/** Button text helper: "Show 12 places", "Show 1 place", "No places". UI decides final copy/styling. */
export function showPlacesLabel(count: number | null | undefined): string {
  if (count == null || !Number.isFinite(count)) return 'Show places';
  if (count <= 0) return 'Show 0 places';
  return `Show ${count} ${count === 1 ? 'place' : 'places'}`;
}
