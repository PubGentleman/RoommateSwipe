import { isEligibleSharedHomeListing, LISTING_TYPE_ROOM_IN_HOST_HOME } from '../constants/sharedLivingGenderPref';
import { roomKindOf, leaseKindOf, listingTypeForRoomType, canonicalRoomType } from '../utils/listingKinds';
import { assertLicensedFor } from './licenseService';
import { supabase } from '../lib/supabase';
import { storedCityValuesFor } from '../constants/launchCities';
import { resolveListingDeposit } from '@/utils/money';
import { depositColumnsExist, isMissingColumnError, __setDepositColumnsExistForTests as __setDepositColumnsMissingRaw } from '@/utils/listingDepositStorage';
const __setDepositColumnsMissing = () => __setDepositColumnsMissingRaw(false);
import { requestListingWalkScore, updateTouchesLocation } from './listingWalkScore';
import {
  backgroundCheckAllowed,
  findDiscriminatoryListingPhrases,
  NOT_PUBLICLY_ASSISTED_ATTESTATION_VERSION,
} from '../utils/matchingCore';
import { Property } from '../types/models';
import { ListingCopyBlockedError } from '../constants/listingCopyRules';
import { StorageService } from '../utils/storage';
import { validateAndSanitize } from '../utils/inputValidation';
import { displayNameOf } from '../utils/displayName';
import { BOOST_TIERS, boostTypeForDuration, isListingBoostActive, orderBoostedFirst } from '../supabase/functions/_shared/boosts.ts';
import type { ListingBoost } from '../types/models';
import { stripMatchingGapsColumns, MATCHING_GAPS_ENABLED } from '../constants/matchingGapsFlags';
import { sanitizeIdealRenterPrefs } from '../supabase/functions/_shared/matching/idealRenter';
import { leaseMonthsOf } from '../supabase/functions/_shared/matching/moveBasics';

/**
 * Matching gaps (draft 193): keep lease_terms_offered to the four listings_lease_term_check values and ideal_renter_prefs to the
 * allow-listed lifestyle keys (never a protected class), then drop both while MATCHING_GAPS_ENABLED is off.
 */
export function prepareMatchingGapsListingColumns(row: Record<string, any>, enabled?: boolean): Record<string, any> {
  if ('lease_terms_offered' in row) {
    const arr = Array.isArray(row.lease_terms_offered) ? row.lease_terms_offered : [];
    const ok = ['month_to_month', '6_months', '12_months', '24_months'].filter((v) => arr.includes(v) && leaseMonthsOf(v) != null);
    row.lease_terms_offered = ok.length ? ok : null;
  }
  if ('ideal_renter_prefs' in row) row.ideal_renter_prefs = sanitizeIdealRenterPrefs(row.ideal_renter_prefs);
  return stripMatchingGapsColumns(row, 'listing', enabled);
}

export interface ListingData {
  title: string;
  description?: string;
  rent: number;
  bedrooms?: number;
  bathrooms?: number;
  sqft?: number;
  property_type?: string;
  address?: string;
  city?: string;
  state?: string;
  neighborhood?: string;
  zip_code?: string;
  room_type?: string;
  amenities?: string[];
  photos?: string[];
  available_date?: string;
  is_active?: boolean;
  is_paused?: boolean;
  is_rented?: boolean;
  rented_date?: string | null;
  coordinates?: { lat: number; lng: number };
  transit_info?: any;
  walk_score?: number;
  walk_score_label?: string;
  transit_score?: number;
  transit_score_label?: string;
  host_name?: string;
  host_profile_id?: string;
  existing_roommates?: any[];
  /** Pet rules (draft 171): no_pets | cats_only | dogs_only | cats_and_dogs | all_pets, or null = the host has not said. */
  pet_policy?: string | null;
  /** Pets that live in the home (host / roommates): dog | cat | other. [] = none, null = not stated. */
  home_pet_kinds?: string[] | null;
  listing_type?: string;
  lease_term?: string | null;
  unit_number?: string | null;
  parking_type?: string | null;
  mls_number?: string | null;
  existing_roommates_count?: number;
  host_lives_in?: boolean;
  not_publicly_assisted_attested_at?: string | null;
  not_publicly_assisted_attestation_version?: string | null;
  live_in_attested?: boolean;
  live_in_attested_at?: string | null;
  live_in_attestation_version?: string | null;
  live_in_pref_suspended?: boolean;
  preferred_tenant_gender?: string | null;
  outreach_unlocked_at?: string;
  assigned_agent_id?: string;
  is_archived?: boolean;
  archived_at?: string | null;
  /** Matching gaps (draft 193): every lease length offered, and optional ideal-renter preferences (non-live-in listings). */
  lease_terms_offered?: string[] | null;
  ideal_renter_prefs?: Record<string, any> | null;
  /** Security deposit (draft 186). Only written once the columns exist; see utils/listingDepositStorage.ts. */
  deposit_mode?: 'none' | 'required' | 'amount' | null;
  security_deposit?: number | null;
  /** Description with the legacy deposit marker lines, used if the deposit columns turn out to be missing. */
  legacy_description?: string;
}

/** ListingBoost from the real columns (boost_active / boost_expires_at / boost_duration …). Server-written only. */
export function listingBoostFromRow(l: any): ListingBoost | undefined {
  if (!l || !l.boost_active || !l.boost_expires_at) return undefined;
  const type = boostTypeForDuration(l.boost_duration) ?? 'quick';
  const tier = BOOST_TIERS[type];
  const expiresAt = String(l.boost_expires_at);
  return {
    listingId: l.id,
    boostType: type,
    duration: tier.duration,
    price: l.boost_used_freeboost ? 0 : tier.cents / 100,
    startedAt: new Date(Date.parse(expiresAt) - tier.hours * 3_600_000).toISOString(),
    expiresAt,
    isActive: isListingBoostActive(l),
    usedFreeboost: !!l.boost_used_freeboost,
    includesFeaturedBadge: !!l.boost_includes_featured_badge,
    badgeLabel: l.boost_badge_label ?? null,
    includesTopPicks: type === 'extended',
    includesAnalytics: type !== 'quick',
  };
}

export function mapListingToProperty(l: any, fallbackHostName?: string): Property {
  const coords = l.coordinates
    ? l.coordinates.lat !== undefined
      ? { lat: l.coordinates.lat, lng: l.coordinates.lng }
      : l.coordinates.latitude !== undefined
        ? { lat: l.coordinates.latitude, lng: l.coordinates.longitude }
        : undefined
    : undefined;

  return {
    id: l.id,
    title: l.title || '',
    description: l.description || '',
    price: l.rent || 0,
    // Keep a studio's 0 (shown as "Studio"); only null/undefined/blank falls back to 1.
    bedrooms: l.bedrooms == null || l.bedrooms === '' ? 1 : Number(l.bedrooms),
    bathrooms: l.bathrooms || 1,
    sqft: l.sqft || 0,
    // One set of kinds (utils/listingKinds.ts): web 'private'/'shared' read as 'room'/'shared_room'; web building types read as 'lease'.
    propertyType: leaseKindOf(l.property_type),
    roomType: roomKindOf(l),
    listing_type: l.listing_type === LISTING_TYPE_ROOM_IN_HOST_HOME ? LISTING_TYPE_ROOM_IN_HOST_HOME : listingTypeForRoomType(l.room_type ?? l.listing_type),
    city: l.city || '',
    state: l.state || '',
    neighborhood: l.neighborhood || '',
    zip_code: l.zip_code || '',
    address: l.address || '',
    availableDate: l.available_date || undefined,
    rentedDate: l.rented_date || undefined,
    amenities: l.amenities || [],
    photos: l.photos || [],
    available: (l.is_active ?? true) && !(l.is_paused ?? false) && !(l.is_rented ?? false),
    isPaused: !!l.is_paused,
    isRented: !!l.is_rented,
    hostId: l.host_id || '',
    hostName: displayNameOf(l.host, '') || l.host_name || fallbackHostName || 'Host',
    hostProfileId: l.host_profile_id || l.host_id || '',
    // There is no listings.is_featured column; "featured" placement only comes from a live paid boost.
    featured: false,
    existingRoommates: l.existing_roommates || [],
    hostLivesIn: l.host_lives_in ?? false,
    existingRoommatesCount: l.existing_roommates_count ?? 0,
    rooms_available: l.rooms_available ?? undefined,
    // Rooms for rent (draft 195): present only once the draft is applied and the host priced rooms one by one.
    openRoomsCount: l.open_rooms_count ?? undefined,
    roomsFromRent: l.rooms_from_rent ?? undefined,
    roomsNextAvailable: l.rooms_next_available ?? undefined,
    coordinates: coords,
    createdAt: l.created_at || undefined,
    transitInfo: l.transit_info || undefined,
    walkScore: l.walk_score ?? undefined,
    walkScoreLabel: l.walk_score_label ?? undefined,
    transitScore: l.transit_score ?? undefined,
    transitScoreLabel: l.transit_score_label ?? undefined,
    walkScoreMeta: l.walkscore_meta ?? undefined,
    roomTypeRaw: l.room_type ?? null,
    bedroomsNum: l.bedrooms ?? null,
    petPolicy: l.pet_policy ?? null,
    homePetKinds: l.home_pet_kinds ?? null,
    leaseTerm: l.lease_term ?? null,
    // Matching gaps (draft 193). null until the columns exist.
    leaseTermsOffered: Array.isArray(l.lease_terms_offered) ? l.lease_terms_offered : null,
    idealRenterPrefs: l.ideal_renter_prefs ?? null,
    average_rating: l.average_rating ?? null,
    review_count: l.review_count ?? 0,
    assigned_agent_id: l.assigned_agent_id ?? undefined,
    hostType: l.host?.host_type || l.host_type || undefined,
    host_badge: l.host_badge ?? null,
    // Gender never filters, ranks or labels a listing: no tenant-gender field is mapped (product rule, see tests/genderGuardrails.test.ts).
    notPubliclyAssistedAttested: !!l.not_publicly_assisted_attested_at,
    liveInAttested: l.live_in_attested === true,
    liveInPrefSuspended: l.live_in_pref_suspended === true,
    ...(isEligibleSharedHomeListing(l) && l.preferred_tenant_gender && l.preferred_tenant_gender !== 'any' ? { sharedHomeGenderPref: l.preferred_tenant_gender } : {}),
    isArchived: l.is_archived ?? false,
    // Security deposit (draft 186 columns, or the legacy description lines). Label: utils/money depositLabel.
    depositMode: resolveListingDeposit(l).mode,
    securityDeposit: resolveListingDeposit(l).amount ?? undefined,
    // Saved but never published (web 'Save draft'): not active, not paused, not rented, not archived.
    isDraft: l.is_active === false && !l.is_paused && !l.is_rented && !l.is_archived,
    archivedAt: l.archived_at ?? undefined,
    listingBoost: listingBoostFromRow(l),
  };
}


export async function getListings(filters?: {
  city?: string;
  minRent?: number;
  maxRent?: number;
  bedrooms?: number;
  roomType?: string;
  cursor?: string | null;
  pageSize?: number;
  /** The viewer: their own listing(s) are never shown back to them in Explore (hosts in renter mode, draft 191). */
  excludeHostId?: string | null;
}): Promise<{ data: any[]; hasMore: boolean }> {
  const limit = filters?.pageSize || 20;
  const applyFilters = (q: any) => {
    q = q.eq('is_active', true).eq('is_rented', false).eq('is_paused', false);
    if (filters?.city) q = q.in('city', storedCityValuesFor(filters.city)); // geo-city-browsing-1222: NYC includes borough spellings
    if (filters?.minRent) q = q.gte('rent', filters.minRent);
    if (filters?.maxRent) q = q.lte('rent', filters.maxRent);
    if (filters?.bedrooms) q = q.eq('bedrooms', filters.bedrooms);
    if (filters?.roomType) q = q.eq('room_type', filters.roomType);
    if (filters?.excludeHostId) q = q.neq('host_id', filters.excludeHostId);
    return q;
  };
  const cols = (await hasSignedInSession()) ? '*' : LISTING_ANON_COLUMNS;
  let query = applyFilters(supabase.from('listings').select(cols))
    .order('created_at', { ascending: false })
    .limit(limit + 1);
  if (filters?.cursor) query = query.lt('created_at', filters.cursor);

  // Boosted first: on the first page, live boosts (boost_active AND boost_expires_at > now — expiry is in the
  // query, no cron needed) are fetched with the same filters and put on top. Later pages are newest-first.
  const boostedQuery = filters?.cursor
    ? null
    : applyFilters(supabase.from('listings').select(cols))
        .eq('boost_active', true)
        .gt('boost_expires_at', new Date().toISOString())
        .order('boost_expires_at', { ascending: false })
        .limit(limit);

  const [{ data, error }, boostedRes] = await Promise.all([query, boostedQuery ?? Promise.resolve({ data: [], error: null })]);
  if (error) throw error;
  if (boostedRes?.error) console.warn('[listingService] boosted listings query failed', boostedRes.error.message);
  const rows = data || [];
  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;
  return { data: mergeBoostedFirst(boostedRes?.data || [], page), hasMore };
}

/** Live boosts first (deduped), then the rest in their original order. Exported for tests. */
export function mergeBoostedFirst(boosted: any[], page: any[], now: number = Date.now()): any[] {
  const seen = new Set<string>();
  const out: any[] = [];
  for (const r of [...boosted.filter((b) => isListingBoostActive(b, now)), ...page]) {
    if (!r?.id || seen.has(r.id)) continue;
    seen.add(r.id);
    out.push(r);
  }
  return orderBoostedFirst(out, (r) => isListingBoostActive(r, now));
}

/**
 * Columns a signed-out visitor may read (draft 98, Dec 7 2026): every listings column except preferred_tenant_gender, which is
 * readable by signed-in users only. anon has no table-wide SELECT, so a signed-out select('*') is refused with 42501.
 */
export const LISTING_ANON_COLUMNS = 'id,title,description,rent,bedrooms,bathrooms,address,city,state,neighborhood,room_type,amenities,photos,available_date,is_active,is_paused,is_rented,coordinates,created_at,updated_at,property_type,sqft,neighborhood_briefing,neighborhood_briefing_at,walk_score,transit_score,assigned_agent_id,listing_type,host_badge,published_at,unit_number,lease_term,pet_policy,parking_type,mls_number,auto_hidden,auto_hidden_reason,host_id,zip_code,host_lives_in,existing_roommates_count,rooms_available,price,available,boost_active,boost_expires_at,boost_duration,boost_used_freeboost,boost_includes_featured_badge,boost_badge_label,transit_info,walk_score_label,transit_score_label,host_name,host_profile_id,existing_roommates,rented_date,requires_background_check,average_rating,not_publicly_assisted_attested_at,not_publicly_assisted_attestation_version,hidden_by_account_deletion,walkscore_meta';

async function hasSignedInSession(): Promise<boolean> {
  try {
    const { data } = await supabase.auth.getSession();
    return !!data?.session?.user?.id;
  } catch {
    return false;
  }
}

async function getListingPublic(id: string) {
  // Signed out (shared listing link): public columns only, so select('*') never 401s for anon.
  const gaps = MATCHING_GAPS_ENABLED ? ',lease_terms_offered,ideal_renter_prefs' : '';
  const cols = (await depositColumnsExist()) ? `${LISTING_ANON_COLUMNS},deposit_mode,security_deposit${gaps}` : `${LISTING_ANON_COLUMNS}${gaps}`;
  let retry = await supabase.from('listings').select(cols).eq('id', id).maybeSingle();
  if (retry.error && cols !== LISTING_ANON_COLUMNS) {
    retry = await supabase.from('listings').select(LISTING_ANON_COLUMNS).eq('id', id).maybeSingle();
  }
  if (retry.error) throw retry.error;
  return retry.data as any;
}

export async function getListing(id: string) {
  if (!(await hasSignedInSession())) return getListingPublic(id);
  const { data, error } = await supabase
    .from('listings')
    .select('*')
    .eq('id', id)
    .maybeSingle();

  if (error && (error as any).code === '42501') {
    // Signed out (shared listing link): read the public columns only.
    // Signed-out visitors can read the deposit columns once draft 186 grants them (it does); before that, description lines.
    // Matching gaps (draft 193 grants anon SELECT on the two new columns): read them only once the flag says the migration is live.
    const gaps = MATCHING_GAPS_ENABLED ? ',lease_terms_offered,ideal_renter_prefs' : '';
    const cols = (await depositColumnsExist()) ? `${LISTING_ANON_COLUMNS},deposit_mode,security_deposit${gaps}` : `${LISTING_ANON_COLUMNS}${gaps}`;
    let retry = await supabase.from('listings').select(cols).eq('id', id).maybeSingle();
    if (retry.error && cols !== LISTING_ANON_COLUMNS) {
      retry = await supabase.from('listings').select(LISTING_ANON_COLUMNS).eq('id', id).maybeSingle();
    }
    if (retry.error) throw retry.error;
    return retry.data as any;
  }
  if (error) throw error;
  return data;
}

export async function getMyListings(userId: string) {
  if (!userId) return [];

  const { data, error } = await supabase
    .from('listings')
    .select('*')
    .eq('host_id', userId)
    .order('created_at', { ascending: false });

  if (error) throw error;
  return data || [];
}

/** Ad-copy rule: text that limits who can apply by gender, gender identity, orientation, family status, religion, source of income etc. is never saved. */
function assertListingCopyAllowed(fields: Record<string, unknown>) {
  const text = [fields.title, fields.description].filter((v) => typeof v === 'string').join('\n');
  const hits = findDiscriminatoryListingPhrases(text);
  if (hits.length > 0) throw new ListingCopyBlockedError(hits);
}

/**
 * Writes one set of kind values (host listings audit Wave 1 items 1, 2, 4): room_type 'room' | 'shared_room' | 'entire',
 * listing_type derived from it ('room' | 'entire_apartment', the only values the DB CHECK allows; the phone used to send 'shared_room',
 * which failed the save), property_type 'lease' | 'sublet' (a web building type such as 'apartment' is stored as 'lease').
 */
export function normalizeListingKinds(row: Record<string, any>): Record<string, any> {
  if (row.room_type != null) {
    const k = canonicalRoomType(row.room_type);
    if (k) row.room_type = k;
    row.listing_type = listingTypeForRoomType(row.room_type);
  } else if (row.listing_type != null) {
    row.listing_type = listingTypeForRoomType(row.listing_type);
  }
  if (row.property_type != null) row.property_type = leaseKindOf(row.property_type);
  return row;
}


/**
 * Draft 186 deposit columns: drop them (and use the description-line copy) while they don't exist.
 * Returns a retry function for the race where the probe said they exist but the write says otherwise.
 */
async function prepareDepositColumns(row: Record<string, any>, legacyDescription?: string): Promise<Record<string, any> | null> {
  const hasDeposit = 'deposit_mode' in row || 'security_deposit' in row;
  if (!hasDeposit) return null;
  if (await depositColumnsExist()) return null;
  const retry = { ...row };
  delete retry.deposit_mode;
  delete retry.security_deposit;
  if (legacyDescription != null) retry.description = legacyDescription;
  Object.assign(row, retry);
  delete row.deposit_mode;
  delete row.security_deposit;
  return null;
}

function legacyDepositRow(row: Record<string, any>, legacyDescription?: string): Record<string, any> {
  const out = { ...row };
  delete out.deposit_mode;
  delete out.security_deposit;
  if (legacyDescription != null) out.description = legacyDescription;
  return out;
}

export async function createListing(userId: string, listing: ListingData) {
  if (!userId) throw new Error('Not authenticated');

  const ALLOWED_LISTING_FIELDS = [
    'title', 'description', 'rent', 'bedrooms', 'bathrooms', 'sqft', 'property_type',
    'address', 'city', 'state', 'neighborhood', 'zip_code', 'room_type', 'amenities',
    'photos', 'available_date', 'is_active', 'is_paused', 'is_rented',
    'rented_date', 'coordinates', 'transit_info', 'walk_score', 'walk_score_label',
    'transit_score', 'transit_score_label', 'host_name', 'host_profile_id',
    'existing_roommates', 'assigned_agent_id',
    // Fair-housing fields (R1/R12). Previously dropped by this allowlist.
    'host_lives_in', 'existing_roommates_count',
    'requires_background_check', 'not_publicly_assisted_attested_at',
    'not_publicly_assisted_attestation_version',
    'live_in_attested', 'preferred_tenant_gender',
    // Pets (draft 171). pet_policy was missing here, so a host's choice was dropped and the DB default 'no_pets' won.
    'pet_policy', 'home_pet_kinds',
    // Host listings audit Wave 1 (items 2, 5): listing_type (entire units were stored as 'room') and the professional fields (migration 079).
    'listing_type', 'lease_term', 'unit_number', 'parking_type', 'mls_number',
    // Security deposit (draft 186). Stripped again before the write while the columns don't exist.
    'deposit_mode', 'security_deposit',
    // Matching gaps (draft 193). Stripped before the write while MATCHING_GAPS_ENABLED is off (columns not applied yet).
    'lease_terms_offered', 'ideal_renter_prefs',
  ];
  const LISTING_RULES: Record<string, { required?: boolean; maxLength?: number }> = {
    title: { required: true, maxLength: 200 },
    description: { maxLength: 5000 },
    address: { maxLength: 500 },
  };
  const legacyDescription = (listing as any)?.legacy_description as string | undefined;
  const sanitizedListing = validateAndSanitize(listing as unknown as Record<string, unknown>, ALLOWED_LISTING_FIELDS, LISTING_RULES);
  await prepareDepositColumns(sanitizedListing as Record<string, any>, legacyDescription);
  prepareMatchingGapsListingColumns(sanitizedListing as Record<string, any>);
  normalizeListingKinds(sanitizedListing as Record<string, any>);
  assertListingCopyAllowed(sanitizedListing);

  // License gate (agents/companies): verified, active license before placing a listing.
  const { data: hostRow } = await supabase.from('users').select('host_type').eq('id', userId).maybeSingle();
  await assertLicensedFor('create_listing', userId, hostRow?.host_type);
  const payload = await applyListingGates(userId, { host_id: userId, ...sanitizedListing });
  console.log('[createListing] inserting', { host_id: userId, title: payload.title, photos: Array.isArray(payload.photos) ? payload.photos.length : 0 });

  const doInsert = (row: Record<string, any>) => supabase
    .from('listings')
    .insert(row)
    .select()
    .single();
  const insertPromise = doInsert(payload);

  const timeoutPromise = new Promise<{ data: null; error: Error }>((resolve) =>
    setTimeout(() => resolve({ data: null, error: new Error('Publish timed out after 30s. The server did not respond — open your browser console and check for a [createListing] error, or try again.') }), 30000),
  );

  let { data, error } = (await Promise.race([insertPromise as any, timeoutPromise])) as any;

  if (error && isMissingColumnError(error) && ('deposit_mode' in payload || 'security_deposit' in payload)) {
    // Draft 186 not applied after all: save the deposit as description lines instead.
    __setDepositColumnsMissing();
    const retry = await doInsert(legacyDepositRow(payload, legacyDescription));
    data = retry.data; error = retry.error;
  }
  if (error) {
    console.warn('[createListing] insert error', { message: (error as any)?.message, code: (error as any)?.code, details: (error as any)?.details, hint: (error as any)?.hint, payloadKeys: Object.keys(payload) });
    throw error;
  }
  console.log('[createListing] success', { id: data?.id });
  requestListingWalkScore(data?.id);
  return data;
}

/**
 * Client-side copy of the R1/R12 gates. The authoritative check is the DB trigger
 * in supabase/migrations/20261130000300_listing_fair_housing_gate.sql.
 */
export async function applyListingGates(hostId: string, row: Record<string, any>): Promise<Record<string, any>> {
  let hostType: string | null = null;
  try {
    const { data } = await supabase.from('users').select('host_type').eq('id', hostId).maybeSingle();
    hostType = data?.host_type ?? null;
  } catch {}
  const out: Record<string, any> = { ...row };
  if (out.not_publicly_assisted_attested_at && !out.not_publicly_assisted_attestation_version) {
    out.not_publicly_assisted_attestation_version = NOT_PUBLICLY_ASSISTED_ATTESTATION_VERSION;
  }
  if (hostType === 'agent' || hostType === 'company') out.host_lives_in = false;
  if (out.requires_background_check && !backgroundCheckAllowed(out)) out.requires_background_check = false;
  return out;
}

/** Create a separate, unpublished draft from one of the signed-in host's listings. */
export async function duplicateListingAsDraft(userId: string, listingId: string) {
  if (!userId) throw new Error('Not authenticated');
  const source: any = await getListing(listingId);
  if (!source) throw new Error('Listing not found');
  if (source.host_id !== userId) throw new Error('Only the listing owner can duplicate this listing.');

  const fields = [
    'title', 'description', 'rent', 'bedrooms', 'bathrooms', 'sqft', 'property_type',
    'address', 'city', 'state', 'neighborhood', 'zip_code', 'room_type', 'amenities',
    'photos', 'available_date', 'coordinates', 'transit_info', 'walk_score', 'walk_score_label',
    'transit_score', 'transit_score_label', 'host_name', 'host_profile_id',
    'existing_roommates', 'existing_roommates_count', 'assigned_agent_id', 'host_lives_in',
    'requires_background_check', 'not_publicly_assisted_attested_at',
    'not_publicly_assisted_attestation_version', 'live_in_attested', 'preferred_tenant_gender',
    'pet_policy', 'home_pet_kinds', 'listing_type', 'lease_term', 'unit_number', 'parking_type',
    'lease_terms_offered', 'ideal_renter_prefs', 'deposit_mode', 'security_deposit',
  ];
  const copy: Record<string, any> = {};
  for (const k of fields) {
    if (source[k] !== undefined && source[k] !== null) copy[k] = source[k];
  }
  if (Array.isArray(source.photos)) copy.photos = [...source.photos];
  Object.assign(copy, { is_active: false, is_paused: false, is_rented: false, rented_date: null });

  const rooms = await import('./listingRoomsService');
  const { ROOMS_FOR_RENT_ENABLED } = await import('../constants/roomsForRentFlag');
  let roomDrafts: any[] = [];
  if (ROOMS_FOR_RENT_ENABLED) {
    const { data, error } = await supabase.from('listing_rooms')
      .select('id, listing_id, position, label, rent, size_sqft, notes, private_bath, available_date, photo_urls, status, rented_at')
      .eq('listing_id', listingId).order('position', { ascending: true });
    if (error && !rooms.isMissingRoomsTable(error)) throw new Error(error.message);
    const utils = await import('../utils/roomsForRent');
    roomDrafts = utils.sortRooms((data || []).map(utils.normalizeRoom).filter((r): r is NonNullable<typeof r> => !!r))
      .map((r) => ({ ...utils.roomToDraft(r), id: undefined, status: 'open' as const }));
  }

  const created: any = await createListing(userId, copy as ListingData);
  if (roomDrafts.length) {
    try {
      await rooms.saveListingRooms(created.id, roomDrafts);
    } catch (e: any) {
      try {
        await deleteListing(created.id, userId);
      } catch {
        throw new Error('The draft copy was created, but its rooms could not be copied. Edit the draft before publishing.');
      }
      throw new Error(e?.message || 'Could not copy the listing rooms.');
    }
  }
  return created;
}

export async function updateListing(id: string, updates: Partial<ListingData>, userId?: string) {
  const ALLOWED_UPDATE_FIELDS = [
    'title', 'description', 'rent', 'bedrooms', 'bathrooms', 'sqft', 'property_type',
    'address', 'city', 'state', 'neighborhood', 'zip_code', 'room_type', 'amenities',
    'photos', 'available_date', 'is_active', 'is_paused', 'is_rented',
    'rented_date', 'coordinates', 'transit_info', 'walk_score', 'walk_score_label',
    'transit_score', 'transit_score_label', 'host_name', 'host_profile_id',
    'existing_roommates', 'assigned_agent_id',
    'is_archived', 'archived_at',
    // Fair-housing fields (R1/R12). Previously dropped by this allowlist.
    'host_lives_in', 'existing_roommates_count',
    'requires_background_check', 'not_publicly_assisted_attested_at',
    'not_publicly_assisted_attestation_version',
    'live_in_attested', 'preferred_tenant_gender',
    // Pets (draft 171). pet_policy was missing here, so a host's choice was dropped and the DB default 'no_pets' won.
    'pet_policy', 'home_pet_kinds',
    // Host listings audit Wave 1 (items 2, 5): listing_type (entire units were stored as 'room') and the professional fields (migration 079).
    'listing_type', 'lease_term', 'unit_number', 'parking_type', 'mls_number',
    // Security deposit (draft 186). Stripped again before the write while the columns don't exist.
    'deposit_mode', 'security_deposit',
    // Matching gaps (draft 193). Stripped before the write while MATCHING_GAPS_ENABLED is off (columns not applied yet).
    'lease_terms_offered', 'ideal_renter_prefs',
  ];
  const LISTING_UPDATE_RULES: Record<string, { maxLength?: number }> = {
    title: { maxLength: 200 },
    description: { maxLength: 5000 },
    address: { maxLength: 500 },
  };
  const legacyDescription = (updates as any)?.legacy_description as string | undefined;
  let sanitizedUpdates = validateAndSanitize(updates as unknown as Record<string, unknown>, ALLOWED_UPDATE_FIELDS, LISTING_UPDATE_RULES);
  await prepareDepositColumns(sanitizedUpdates as Record<string, any>, legacyDescription);
  prepareMatchingGapsListingColumns(sanitizedUpdates as Record<string, any>);
  assertListingCopyAllowed(sanitizedUpdates);
  normalizeListingKinds(sanitizedUpdates as Record<string, any>);
  // Re-evaluate the gate against the merged row so a change to room type,
  // live-in or the attestation clears the preference (R1 "clear it automatically").
  const { data: existing } = await supabase.from('listings').select('*').eq('id', id).maybeSingle();
  if (existing) {
    const gated = await applyListingGates(existing.host_id, { ...existing, ...sanitizedUpdates });
    sanitizedUpdates = {
      ...sanitizedUpdates,
      requires_background_check: gated.requires_background_check,
    };
  }

  let query = supabase
    .from('listings')
    .update(sanitizedUpdates)
    .eq('id', id);

  if (userId) {
    query = query.eq('host_id', userId);
  }

  let { data, error } = await query.select().single();

  if (error && isMissingColumnError(error) && ('deposit_mode' in (sanitizedUpdates as any) || 'security_deposit' in (sanitizedUpdates as any))) {
    __setDepositColumnsMissing();
    let retryQuery = supabase
      .from('listings')
      .update(legacyDepositRow(sanitizedUpdates as Record<string, any>, legacyDescription))
      .eq('id', id);
    if (userId) retryQuery = retryQuery.eq('host_id', userId);
    const retry = await retryQuery.select().single();
    data = retry.data; error = retry.error;
  }
  if (error) throw error;
  // Walk Score: refresh only when the edit touched the address/coordinates (the DB clears stale scores on address change).
  if (updateTouchesLocation(sanitizedUpdates as Record<string, unknown>)) requestListingWalkScore(id);
  return data;
}

export async function deleteListing(id: string, userId?: string) {
  let query = supabase.from('listings').delete().eq('id', id);
  if (userId) query = query.eq('host_id', userId);
  const { error } = await query;
  if (error) throw error;
}

export async function getOutreachStatus(listingId: string): Promise<{
  unlocked: boolean;
  hoursRemaining: number;
}> {
  try {
    const { data } = await supabase
      .from('listings')
      .select('is_rented, rented_date')
      .eq('id', listingId)
      .single();

    if (!data || !data.is_rented || !data.rented_date) {
      return { unlocked: false, hoursRemaining: 48 };
    }

    const unlockTime = new Date(data.rented_date).getTime() + 48 * 60 * 60 * 1000;
    const now = Date.now();
    if (now >= unlockTime) {
      return { unlocked: true, hoursRemaining: 0 };
    }
    const hoursRemaining = Math.ceil((unlockTime - now) / (1000 * 60 * 60));
    return { unlocked: false, hoursRemaining };
  } catch {
    return { unlocked: false, hoursRemaining: 48 };
  }
}

export async function recordListingView(userId: string, listingId: string): Promise<void> {
  try {
    if (!userId) return;
    await supabase.rpc('record_listing_view', {
      p_listing_id: listingId,
      p_viewer_id: userId,
    });
  } catch {}
}

export interface ListingViewStats {
  listingId: string;
  totalViews: number;
  last30Days: number;
  last90Days: number;
}

export async function getListingViewStats(listingIds: string[]): Promise<ListingViewStats[]> {
  if (!listingIds.length) return [];
  const empty = () => listingIds.map(id => ({ listingId: id, totalViews: 0, last30Days: 0, last90Days: 0 }));
  try {
    const { data } = await supabase
      .from('listing_view_stats')
      .select('listing_id, unique_viewers, viewers_last_30')
      .in('listing_id', listingIds);
    if (!data) return empty();
    return listingIds.map(id => {
      const row = data.find((r: any) => r.listing_id === id);
      return {
        listingId: id,
        totalViews: row?.unique_viewers ?? 0,
        last30Days: row?.viewers_last_30 ?? 0,
        last90Days: row?.unique_viewers ?? 0,
      };
    });
  } catch {
    return empty();
  }
}

export async function getCompanyAgents(companyUserId: string): Promise<{ id: string; full_name: string; avatar_url?: string }[]> {
  try {
    const { data, error } = await supabase
      .from('team_members')
      .select('member_id')
      .eq('company_id', companyUserId)
      .eq('status', 'active')
      .eq('role', 'agent');

    if (error || !data || data.length === 0) {
      const allUsers = await StorageService.getUsers();
      return allUsers
        .filter(u => u.hostType === 'agent' && ((u as any).company_id === companyUserId))
        .map(u => ({ id: u.id, full_name: displayNameOf(u, '') || u.name || 'Agent', avatar_url: u.profilePicture }));
    }

    const agentIds = data.filter(d => d.member_id).map(d => d.member_id);
    if (agentIds.length === 0) return [];

    const { data: users } = await supabase
      .from('users')
      .select('id, display_name, avatar_url')
      .in('id', agentIds);

    return (users || []).map(u => ({
      id: u.id,
      full_name: displayNameOf(u, 'Agent'),
      avatar_url: u.avatar_url,
    }));
  } catch {
    const allUsers = await StorageService.getUsers();
    return allUsers
      .filter(u => u.hostType === 'agent' && ((u as any).company_id === companyUserId))
      .map(u => ({ id: u.id, full_name: displayNameOf(u, '') || u.name || 'Agent', avatar_url: u.profilePicture }));
  }
}

export async function reassignListingAgent(listingId: string, newAgentId: string, callerId?: string): Promise<boolean> {
  try {
    const { data: listing } = await supabase
      .from('listings')
      .select('host_id')
      .eq('id', listingId)
      .single();

    if (!listing) return false;

    if (callerId && listing.host_id !== callerId) {
      const { data: callerTeam } = await supabase
        .from('team_members')
        .select('company_id, role')
        .eq('member_id', callerId)
        .eq('status', 'active')
        .in('role', ['admin'])
        .limit(1)
        .single();

      if (!callerTeam) {
        console.error('[listingService] Unauthorized reassignment attempt');
        return false;
      }

      const { data: ownerTeam } = await supabase
        .from('team_members')
        .select('company_id')
        .eq('member_id', listing.host_id)
        .eq('company_id', callerTeam.company_id)
        .limit(1)
        .single();

      if (!ownerTeam) {
        console.error('[listingService] Cross-company reassignment blocked');
        return false;
      }
    }

    const { error } = await supabase
      .from('listings')
      .update({ assigned_agent_id: newAgentId || null })
      .eq('id', listingId);

    return !error;
  } catch {
    return false;
  }
}

export async function getCompanyListingsWithAgents(companyUserId: string): Promise<any[]> {
  try {
    const { data: teamMembers } = await supabase
      .from('team_members')
      .select('member_id')
      .eq('company_id', companyUserId)
      .eq('status', 'active');

    const agentIds = (teamMembers || []).filter(d => d.member_id).map(d => d.member_id);
    const allHostIds = [companyUserId, ...agentIds];

    const { data, error } = await supabase
      .from('listings')
      .select('*')
      .in('host_id', allHostIds)
      .order('created_at', { ascending: false });

    if (error) return [];
    return data || [];
  } catch {
    return [];
  }
}

export async function getAgentStats(companyUserId: string): Promise<{
  agentId: string;
  agentName: string;
  activeListings: number;
  pendingBookings: number;
  confirmedBookings: number;
}[]> {
  try {
    const agents = await getCompanyAgents(companyUserId);
    if (agents.length === 0) return [];

    const agentIds = agents.map(a => a.id);

    const { data: listings } = await supabase
      .from('listings')
      .select('id, assigned_agent_id, is_active, is_rented, is_paused')
      .in('assigned_agent_id', agentIds);

    const { data: bookings } = await supabase
      .from('bookings')
      .select('id, host_id, status')
      .in('host_id', agentIds)
      .in('status', ['pending', 'confirmed']);

    return agents.map(agent => ({
      agentId: agent.id,
      agentName: displayNameOf(agent, ''),
      activeListings: (listings || []).filter(l =>
        l.assigned_agent_id === agent.id && l.is_active && !l.is_rented && !l.is_paused
      ).length,
      pendingBookings: (bookings || []).filter(b => b.host_id === agent.id && b.status === 'pending').length,
      confirmedBookings: (bookings || []).filter(b => b.host_id === agent.id && b.status === 'confirmed').length,
    }));
  } catch {
    return [];
  }
}

export interface AgentConversationSummary {
  id: string;
  renterName: string;
  listingTitle: string;
  listingId: string;
  status: string;
  lastActivity: string;
}

export interface AgentBookingSummary {
  id: string;
  renterName: string;
  listingTitle: string;
  listingId: string;
  status: string;
  moveInDate: string;
  monthlyRent: number;
  createdAt: string;
}

export async function getAgentDetailData(agentId: string, callerId?: string): Promise<{
  conversations: AgentConversationSummary[];
  bookings: AgentBookingSummary[];
}> {
  if (callerId && agentId !== callerId) {
    const { data: callerTeam } = await supabase
      .from('team_members')
      .select('company_id, role')
      .eq('member_id', callerId)
      .eq('status', 'active')
      .in('role', ['admin'])
      .limit(1)
      .single();

    if (!callerTeam) {
      console.warn('[listingService] Unauthorized agent detail access');
      return { conversations: [], bookings: [] };
    }

    const { data: agentTeam } = await supabase
      .from('team_members')
      .select('company_id')
      .eq('member_id', agentId)
      .eq('company_id', callerTeam.company_id)
      .limit(1)
      .single();

    if (!agentTeam) {
      console.warn('[listingService] Cross-company agent detail access blocked');
      return { conversations: [], bookings: [] };
    }
  }
  try {
    const { data: groups } = await supabase
      .from('groups')
      .select(`
        id, inquiry_status, created_at,
        listing:listings(id, title),
        members:group_members(user_id, is_host)
      `)
      .eq('host_id', agentId)
      .eq('type', 'listing_inquiry')
      .order('created_at', { ascending: false })
      .limit(10);

    const conversations: AgentConversationSummary[] = [];
    if (groups) {
      const renterIds = groups
        .flatMap((g: any) => (g.members || []).filter((m: any) => !m.is_host).map((m: any) => m.user_id))
        .filter(Boolean);

      const uniqueRenterIds = [...new Set(renterIds)];
      let renterNames: Map<string, string> = new Map();
      if (uniqueRenterIds.length > 0) {
        const { data: renters } = await supabase
          .from('users')
          .select('id, display_name')
          .in('id', uniqueRenterIds);
        if (renters) {
          renters.forEach((r: any) => renterNames.set(r.id, displayNameOf(r, 'Renter')));
        }
      }

      for (const g of groups as any[]) {
        const renterMember = (g.members || []).find((m: any) => !m.is_host);
        conversations.push({
          id: g.id,
          renterName: renterMember ? (renterNames.get(renterMember.user_id) || 'Renter') : 'Renter',
          listingTitle: g.listing?.title || 'Listing',
          listingId: g.listing?.id || '',
          status: g.inquiry_status || 'pending',
          lastActivity: g.created_at,
        });
      }
    }

    const { data: bookingData } = await supabase
      .from('bookings')
      .select(`
        id, status, move_in_date, monthly_rent, created_at, listing_id, renter_id,
        listing:listings(id, title),
        renter:users!renter_id(id, display_name)
      `)
      .eq('host_id', agentId)
      .order('created_at', { ascending: false })
      .limit(10);

    const bookings: AgentBookingSummary[] = (bookingData || []).map((b: any) => ({
      id: b.id,
      renterName: displayNameOf(b.renter, 'Renter'),
      listingTitle: b.listing?.title || 'Listing',
      listingId: b.listing?.id || b.listing_id || '',
      status: b.status,
      moveInDate: b.move_in_date,
      monthlyRent: b.monthly_rent,
      createdAt: b.created_at,
    }));

    return { conversations, bookings };
  } catch {
    const { StorageService } = await import('../utils/storage');
    const interestCards = await StorageService.getInterestCards();
    const agentCards = interestCards.filter((c: any) => c.hostId === agentId);
    const conversations: AgentConversationSummary[] = agentCards.slice(0, 10).map((c: any) => ({
      id: c.id,
      renterName: c.renterName || 'Renter',
      listingTitle: c.propertyTitle || 'Listing',
      listingId: c.propertyId || '',
      status: c.status || 'pending',
      lastActivity: c.createdAt || new Date().toISOString(),
    }));
    return { conversations, bookings: [] };
  }
}

/**
 * Host reassignment runs in the database (draft migration 09: reassign_group_host). It checks that the caller is the current host or an
 * active company admin of the same company. The old client code deleted and re-inserted group_members, which is not allowed from the browser.
 */
export async function reassignConversation(
  groupId: string,
  listingId: string,
  newAgentId: string,
  _callerId?: string
): Promise<boolean> {
  try {
    const { error } = await supabase.rpc('reassign_group_host', {
      p_group_id: groupId,
      p_new_host_id: newAgentId,
      p_listing_id: listingId || null,
    });
    if (error) throw error;
    return true;
  } catch (err) {
    console.warn('[listingService] reassignConversation failed:', err);
    return false;
  }
}

export async function uploadListingPhoto(userId: string, uriOrBlob: string | Blob, fileName: string) {
  if (!userId) throw new Error('Not authenticated');

  let blob: Blob;
  if (typeof uriOrBlob === 'string') {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    let response: Response;
    try {
      response = await fetch(uriOrBlob, { signal: controller.signal });
      clearTimeout(timeout);
    } catch {
      clearTimeout(timeout);
      throw new Error('Image fetch timed out');
    }
    blob = await response.blob();
  } else {
    blob = uriOrBlob;
  }

  // Pass 22: an empty upload still returns 200 and later renders as a broken image. Refuse it.
  if (!blob || blob.size === 0) throw new Error('That photo file is empty. Choose the photo again.');

  const filePath = `${userId}/${fileName}`;
  const contentType = blob.type || 'image/jpeg';

  // Dec 14 2026: browser tests saw "Upload timed out after 45s" while Supabase logged no upload
  // request at all, so the request stalled on the client before it was sent. The old code waited
  // 45s once and gave up. Now: shorter per-attempt timeout and automatic retries (same path with
  // upsert, so a late first attempt can't create a duplicate), then a clear message.
  const ATTEMPT_TIMEOUT_MS = 20000;
  const MAX_ATTEMPTS = 3;
  let lastError: any = null;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    let timer: any;
    const timeoutPromise = new Promise<{ error: Error; timedOut: true }>((resolve) => {
      timer = setTimeout(() => resolve({ error: new Error('Upload timed out. Check your connection and try again.'), timedOut: true }), ATTEMPT_TIMEOUT_MS);
    });
    let result: any;
    try {
      const uploadPromise = supabase.storage
        .from('listing-photos')
        .upload(filePath, blob, { upsert: true, contentType, cacheControl: '3600' });
      // A late failure of a timed-out attempt must not become an unhandled rejection.
      uploadPromise.then(() => {}, () => {});
      result = await Promise.race([uploadPromise, timeoutPromise]);
    } catch (e) {
      result = { error: e };
    } finally {
      clearTimeout(timer);
    }
    if (!result?.error) { lastError = null; break; }
    lastError = result.error;
    const status = Number(result.error?.status ?? result.error?.statusCode ?? 0);
    const retryable = result.timedOut || !status || status === 408 || status === 429 || status >= 500
      || /network|fetch|timeout|timed out|lock/i.test(String(result.error?.message ?? ''));
    console.warn('[uploadListingPhoto] attempt failed', { attempt, timedOut: !!result.timedOut, status: status || undefined, message: result.error?.message });
    if (!retryable || attempt === MAX_ATTEMPTS) break;
    await new Promise((r) => setTimeout(r, 800 * attempt));
  }
  if (lastError) throw lastError;

  const { data: urlData } = supabase.storage
    .from('listing-photos')
    .getPublicUrl(filePath);

  return urlData.publicUrl;
}


/**
 * Real number of this host's live listings (active, not paused, rented or archived), from the server.
 * Host listings audit Wave 1 item 7: the phone form used a device-only counter that was always 0, so the plan cap never triggered.
 * Returns null when the count can't be read (callers then block rather than guess).
 */
/**
 * Pure active-listing count matching My Listings (`getStatus(p) === 'active'`):
 * treats null/undefined `is_paused`, `is_rented`, and `is_archived` as false instead of excluding live rows.
 */
export function countActiveFromListingRows(rows: readonly any[] | null | undefined): number {
  return (rows || []).filter((r) => {
    if (!r) return false;
    if (r.is_archived === true || r.isArchived === true) return false;
    if (r.is_draft === true || r.isDraft === true) return false;
    if (r.is_rented === true || r.isRented === true || r.rented_date || r.rentedDate) return false;
    if (r.is_paused === true || r.isPaused === true) return false;
    if (r.is_active === false || r.isActive === false || r.available === false) return false;
    return true;
  }).length;
}

export async function countActiveListings(hostId: string): Promise<number | null> {
  if (!hostId) return null;
  try {
    // Treat null boolean flags as false so rows with NULL is_paused/is_rented/is_archived stay in sync with My Listings.
    // Recommended DB index (do not apply here): CREATE INDEX IF NOT EXISTS idx_listings_host_created ON public.listings(host_id, created_at DESC);
    const { count, error } = await supabase
      .from('listings')
      .select('id', { count: 'exact', head: true })
      .eq('host_id', hostId)
      // Parity with countActiveFromListingRows / My Listings: NULL is_active counts as active (available: is_active ?? true),
      // and a rented_date marks the listing rented. (listings has no is_draft column.)
      .or('is_active.is.null,is_active.eq.true')
      .is('rented_date', null)
      .or('is_paused.is.null,is_paused.eq.false')
      .or('is_rented.is.null,is_rented.eq.false')
      .or('is_archived.is.null,is_archived.eq.false');
    if (error) {
      console.warn('[countActiveListings] query failed:', error.code || '', error.message || error);
      return null;
    }
    return count ?? 0;
  } catch (e: any) {
    console.warn('[countActiveListings] request failed:', e?.message || e);
    return null;
  }
}

/**
 * publish-plan-check: countActiveListings with retries, for publish / activate checks.
 * A single transient network or token-refresh failure used to block publishing with "Unable to verify plan".
 * Returns null only if every attempt failed (each failure is logged by countActiveListings).
 */
export async function countActiveListingsWithRetry(hostId: string, attempts = 3, delayMs = 600): Promise<number | null> {
  if (!hostId) return null;
  for (let i = 0; i < attempts; i++) {
    const n = await countActiveListings(hostId);
    if (n !== null) return n;
    if (i < attempts - 1) await new Promise((r) => setTimeout(r, delayMs * (i + 1)));
  }
  console.warn('[countActiveListings] all', attempts, 'attempts failed for host', hostId);
  return null;
}
