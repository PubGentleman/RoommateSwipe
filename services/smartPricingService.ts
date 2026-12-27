/**
 * Rhome Pi Smart Pricing data service (CTO-124, Dec 25 2026).
 *
 * Reads REAL active listings from public.listings (read-only) and hands them to the pure engine in
 * utils/smartPricing.ts. No writes, no AI calls, $0 extra cost. If the read fails, the engine still returns the
 * labeled NYC reference range with compCount 0 rather than inventing comps.
 */
import { supabase } from '../lib/supabase';
import { suggestSmartPrice, type SmartPricingCompRow, type SmartPricingResult, type SmartPricingSubject } from '../utils/smartPricing';

export const SMART_PRICING_COMP_COLUMNS =
  'id,rent,price,neighborhood,city,zip_code,room_type,amenities,bedrooms,rooms_available,transit_score,is_active,is_paused,is_rented';

export const SMART_PRICING_MAX_ROWS = 1000;

export interface SmartPricingFetch {
  comps: SmartPricingCompRow[];
  /** True when the listings read failed; the suggestion then uses the reference range only. */
  loadFailed: boolean;
}

export async function fetchSmartPricingComps(client: { from: (t: string) => any } = supabase): Promise<SmartPricingFetch> {
  try {
    const { data, error } = await client
      .from('listings')
      .select(SMART_PRICING_COMP_COLUMNS)
      .eq('is_active', true)
      .limit(SMART_PRICING_MAX_ROWS);
    if (error) return { comps: [], loadFailed: true };
    return { comps: Array.isArray(data) ? (data as SmartPricingCompRow[]) : [], loadFailed: false };
  } catch {
    return { comps: [], loadFailed: true };
  }
}

export async function getSmartPricingSuggestion(
  subject: SmartPricingSubject,
  client?: { from: (t: string) => any },
): Promise<SmartPricingResult & { loadFailed: boolean }> {
  const { comps, loadFailed } = await fetchSmartPricingComps(client ?? supabase);
  return { ...suggestSmartPrice(subject, comps), loadFailed };
}

// ---------------------------------------------------------------------------------------------------------------
// CTO-147 (Dec 26 2026): comparable-listing helper data.
// Reads active listings AND historical rented/filled listings (read-only). RLS still applies: other hosts' rented
// listings are only returned when the database allows this viewer to read them. No writes, no AI, $0 extra cost.
// ---------------------------------------------------------------------------------------------------------------
import {
  computeComparablePricing,
  type ComparableCompRow,
  type ComparablePricingResult,
  type ComparablePricingSubject,
} from '../utils/smartPricing';

export const COMPARABLE_COMP_COLUMNS =
  'id,title,rent,price,neighborhood,city,zip_code,room_type,bedrooms,rooms_available,open_rooms_count,rooms_from_rent,is_active,is_paused,is_rented,rented_date,is_archived,auto_hidden,hidden_by_account_deletion,available';

export interface ComparableCompsFetch {
  comps: ComparableCompRow[];
  loadFailed: boolean;
}

export async function fetchComparableComps(client: { from: (t: string) => any } = supabase): Promise<ComparableCompsFetch> {
  try {
    const { data, error } = await client
      .from('listings')
      .select(COMPARABLE_COMP_COLUMNS)
      .or('is_active.eq.true,is_rented.eq.true')
      .limit(SMART_PRICING_MAX_ROWS);
    if (error) return { comps: [], loadFailed: true };
    return { comps: Array.isArray(data) ? (data as ComparableCompRow[]) : [], loadFailed: false };
  } catch {
    return { comps: [], loadFailed: true };
  }
}

export async function getComparablePricing(
  subject: ComparablePricingSubject,
  client?: { from: (t: string) => any },
): Promise<ComparablePricingResult & { loadFailed: boolean }> {
  const { comps, loadFailed } = await fetchComparableComps(client ?? supabase);
  return { ...computeComparablePricing(subject, comps), loadFailed };
}
