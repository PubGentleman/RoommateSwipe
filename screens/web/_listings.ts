import { isEligibleSharedHomeListing } from '../../constants/sharedLivingGenderPref';
import { canonicalRoomType } from '../../utils/listingKinds';
import { useEffect, useState, useCallback, useRef } from 'react';
import { isListingBoostActive } from '../../supabase/functions/_shared/boosts.ts';
import { getListings } from '../../services/listingService';
import { normalizeLegacyAmenity } from '../../constants/amenities';
import { listingAllowsPets } from '../../supabase/functions/_shared/matching/pets';
import { ROOMS_FOR_RENT_ENABLED } from '../../constants/roomsForRentFlag';
import { roomsCardPrice, roomsNextAvailable, type ListingRoom } from '../../utils/roomsForRent';
import { fetchRoomsForListings } from '../../services/listingRoomsService';

import { palette } from '../../constants/tokens';
import { normalizeCardPhotos } from '../../utils/cardHostIdentity';
import { fetchListingHostPreviews, hostKeyOf } from '../../services/listingHostPreviewService';
import { fetchListingInterestCounts } from '../../services/listingInterestCountService';
export type WebListingBeds = 'studio' | '1' | '2' | '3+';

export type WebListing = {
  id: string;
  price: string;
  rent: number;
  neighborhood: string;
  /** listings.title, shown on Explore cards. */
  title?: string;
  /** listings.city, for geolocation city scoping (geo-city-browsing-1222). */
  city?: string | null;
  meta: string;
  photo?: string;
  /** All listing photos for the card carousel (falls back to [photo]). */
  photos?: string[];
  /** listings.host_profile_id || listings.host_id, to look up the public host row. */
  hostId?: string | null;
  /** Public host identity for the card host row (name, avatar, type, verified, rating). */
  host?: import('../../utils/cardHostIdentity').CardHostIdentity | null;
  /** listings.property_type ('lease' | 'sublet'). */
  propertyType?: string | null;
  grad: [string, string];
  type: 'Entire Unit' | 'Private Room' | 'Shared Room';
  beds: WebListingBeds;
  // Display-label amenities (e.g. 'Pet Friendly') used by the advanced
  // amenity filter UI on WebExploreScreen.
  amenities: string[];
  // Normalized raw amenity ids (e.g. 'pet_friendly', 'no_fee') used by the
  // quick filter chips that need to query specific feature flags.
  amenityIds: string[];
  petPolicy?: string | null;
  /** Pets that live in the home (listings.home_pet_kinds). */
  homePetKinds?: string[] | null;
  availableDate?: string | null;
  badge?: string;
  /** Live paid/credit boost (boost_active AND boost_expires_at > now). */
  boosted?: boolean;
  featured?: boolean;
  createdAt?: string;
  lat?: number;
  lng?: number;
  /** Saved transit_info from the listing (stops, lines) and the neighborhood, for the transit row on cards. */
  transitInfo?: any;
  transitNeighborhood?: string | null;
  /** Walk Score(R) / Transit Score(R) saved by listing-walkscore, with Walk Score's attribution links. */
  walkScore?: number | null;
  walkScoreLabel?: string | null;
  transitScore?: number | null;
  transitScoreLabel?: string | null;
  walkScoreMeta?: any;
  /** Raw facts for the renter's apartment fit (utils/apartmentFit.ts). */
  roomTypeRaw?: string | null;
  /** The host lives in the unit (listings.host_lives_in): drives the live-in "You & the host" score. */
  hostLivesIn?: boolean | null;
  liveInAttested?: boolean;
  liveInPrefSuspended?: boolean;
  sharedHomeGenderPref?: string | null;
  listingType?: string | null;
  bedroomsNum?: number | null;
  leaseTerm?: string | null;
  /** Matching gaps (draft 193). */
  leaseTermsOffered?: string[] | null;
  idealRenterPrefs?: Record<string, any> | null;
  /** Rooms for rent (draft 195, flag on): the listing's room rows; cards say "Rooms from $X", budget uses each room's price. */
  rooms?: ListingRoom[];
  /** True when price shows the per-room line instead of the listing total. */
  perRoomPrice?: boolean;
  /** Upfront cost & dealbreaker fields for apartment card v2. */
  depositMode?: 'none' | 'required' | 'amount' | null;
  securityDeposit?: number | null;
  noFee?: boolean | null;
  brokerFee?: number | null;
  privateBath?: boolean | null;
  petsAllowed?: boolean | null;
  /** Live aggregate interest count from server RPC (0 / undefined = hidden on card). */
  interestCount?: number | null;
  /** A1 card facts (Design Batch 1). */
  address?: string | null;
  bathrooms?: number | null;
  sqft?: number | null;
  description?: string | null;
};

const GRADIENTS: [string, string][] = [
  [palette.coral, '#FFA500'],
  ['#4ECDC4', '#5B7FFF'],
  ['#3ECF8E', '#4ECDC4'],
  ['#5B7FFF', palette.amber],
  ['#FFA500', palette.coral],
  ['#E85555', palette.amber],
  [palette.amber, palette.coral],
  ['#5B7FFF', '#3ECF8E'],
];

function pickGradient(id: string): [string, string] {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return GRADIENTS[h % GRADIENTS.length];
}

function formatPrice(rent: number): string {
  if (!Number.isFinite(rent) || rent <= 0) return 'Price on request';
  return `$${rent.toLocaleString('en-US')}/mo`;
}

function formatType(roomType?: string): WebListing['type'] {
  // Phone listings use 'shared_room' (it used to fall through to "Entire Unit").
  const k = canonicalRoomType(roomType);
  if (k === 'room') return 'Private Room';
  if (k === 'shared_room') return 'Shared Room';
  return 'Entire Unit';
}

function formatMeta(l: any): string {
  const room = formatType(l.room_type);
  const parts: string[] = [];
  if (room === 'Entire Unit') {
    if (l.bedrooms != null) parts.push(`${l.bedrooms}BR`);
    if (l.bathrooms != null) parts.push(`${l.bathrooms}BA`);
  } else {
    parts.push(room);
  }
  if (l.sqft) parts.push(`${l.sqft} sqft`);
  return parts.join(' · ') || room;
}

function formatBeds(l: any): WebListingBeds {
  const b = Number(l.bedrooms);
  if (!Number.isFinite(b) || b <= 0) return 'studio';
  if (b === 1) return '1';
  if (b === 2) return '2';
  return '3+';
}

function deriveAmenityIds(l: any): string[] {
  const list = Array.isArray(l.amenities) ? l.amenities : [];
  return list
    .filter((a: any) => typeof a === 'string')
    .map((a: string) => normalizeLegacyAmenity(a));
}

/** Pet friendly = the policy allows some pets; with no policy set, the "Pet friendly" amenity decides. */
export function isPetFriendly(amenityIds: string[], petPolicy: string | null | undefined): boolean {
  const allows = listingAllowsPets(petPolicy, amenityIds.includes('pet_friendly') ? ['Pet friendly'] : []);
  // A policy that says "no pets" next to a Pet-friendly amenity is a contradiction (the old form defaulted to no_pets): the amenity still shows the chip.
  return allows === true || (allows === null && amenityIds.includes('pet_friendly'));
}

function deriveAmenityLabels(ids: string[], petPolicy: string | null | undefined): string[] {
  const labels: string[] = [];
  // "Pet Friendly" (Dec 7 2026): any policy that allows some pets (all_pets, cats_and_dogs, cats_only, dogs_only), or the amenity when the policy is
  // not set. The old test looked for 'allowed' (never a stored value) and ignored all_pets / cats_and_dogs, and no_pets was the default.
  if (isPetFriendly(ids, petPolicy)) labels.push('Pet Friendly');
  if (ids.includes('no_fee')) labels.push('No Fee');
  if (ids.includes('furnished')) labels.push('Furnished');
  if (ids.includes('in_unit_laundry') || ids.includes('in_building_laundry')) labels.push('Laundry');
  if (ids.includes('gym')) labels.push('Gym');
  if (ids.includes('parking')) labels.push('Parking');
  return labels;
}

export function mapToWebListing(l: any, rooms?: ListingRoom[] | null): WebListing {
  const roomsPrice = ROOMS_FOR_RENT_ENABLED ? roomsCardPrice({ rooms, roomsFromRent: l.rooms_from_rent, openRoomsCount: l.open_rooms_count }) : null;
  const photo = Array.isArray(l.photos) && l.photos.length > 0 ? l.photos[0] : undefined;
  const amenityIds = deriveAmenityIds(l);
  const petPolicy = l.pet_policy ?? null;
  return {
    id: String(l.id),
    rent: l.rent || 0,
    price: roomsPrice ?? formatPrice(l.rent || 0),
    perRoomPrice: !!roomsPrice,
    neighborhood: l.neighborhood || l.city || 'Location TBD',
    title: typeof l.title === 'string' ? l.title.trim() : '',
    city: l.city ?? null,
    meta: formatMeta(l),
    address: l.address ?? null,
    bathrooms: l.bathrooms ?? null,
    sqft: l.sqft ?? null,
    description: typeof l.description === 'string' ? l.description : null,
    photo,
    photos: normalizeCardPhotos(l.photos, photo),
    hostId: l.host_profile_id || l.host_id || null,
    host: l.host_name ? { name: String(l.host_name), avgRating: l.average_rating ?? null } : null,
    propertyType: l.property_type ?? null,
    grad: pickGradient(String(l.id)),
    type: formatType(l.room_type),
    beds: formatBeds(l),
    amenities: deriveAmenityLabels(amenityIds, petPolicy),
    amenityIds,
    petPolicy,
    homePetKinds: Array.isArray(l.home_pet_kinds) ? l.home_pet_kinds : null,
    // Rooms for rent: the earliest OPEN room's date when rooms are priced one by one.
    availableDate: (ROOMS_FOR_RENT_ENABLED && (roomsNextAvailable(rooms) ?? l.rooms_next_available)) || (l.available_date ?? null),
    badge: isListingBoostActive(l) ? 'Boosted' : undefined,
    boosted: isListingBoostActive(l),
    featured: isListingBoostActive(l) && !!l.boost_includes_featured_badge,
    createdAt: l.created_at,
    lat: l.coordinates?.lat ?? l.coordinates?.latitude ?? l.latitude ?? undefined,
    lng: l.coordinates?.lng ?? l.coordinates?.longitude ?? l.longitude ?? undefined,
    transitInfo: l.transit_info ?? undefined,
    transitNeighborhood: l.neighborhood ?? null,
    walkScore: l.walk_score ?? null,
    walkScoreLabel: l.walk_score_label ?? null,
    transitScore: l.transit_score ?? null,
    transitScoreLabel: l.transit_score_label ?? null,
    walkScoreMeta: l.walkscore_meta ?? null,
    roomTypeRaw: l.room_type ?? null,
    listingType: l.listing_type ?? null,
    bedroomsNum: l.bedrooms ?? null,
    leaseTerm: l.lease_term ?? null,
    leaseTermsOffered: Array.isArray(l.lease_terms_offered) ? l.lease_terms_offered : null,
    idealRenterPrefs: l.ideal_renter_prefs ?? null,
    hostLivesIn: typeof l.host_lives_in === 'boolean' ? l.host_lives_in : null,
    liveInAttested: l.live_in_attested === true,
    liveInPrefSuspended: l.live_in_pref_suspended === true,
    ...(isEligibleSharedHomeListing(l) && l.preferred_tenant_gender && l.preferred_tenant_gender !== 'any' ? { sharedHomeGenderPref: l.preferred_tenant_gender } : {}),
    depositMode: l.deposit_mode ?? null,
    securityDeposit: typeof l.security_deposit === 'number' ? l.security_deposit : null,
    noFee: typeof l.no_fee === 'boolean' ? l.no_fee : null,
    brokerFee: typeof l.broker_fee === 'number' ? l.broker_fee : null,
    privateBath: typeof l.private_bath === 'boolean' ? l.private_bath : (typeof l.private_bathroom === 'boolean' ? l.private_bathroom : null),
    petsAllowed: typeof l.pets_allowed === 'boolean' ? l.pets_allowed : null,
    interestCount: typeof l.interest_count === 'number' ? l.interest_count : null,
    ...(ROOMS_FOR_RENT_ENABLED && rooms && rooms.length ? { rooms } : {}),
  };
}

export type LoadState = 'idle' | 'loading' | 'ready' | 'error';

/** excludeHostId: the viewer, so a host in renter mode never sees their own listing(s) in Explore (draft 191). */
/** Race a promise against a timeout and always clear the timer on settle so no stale timer leaks. */
export function raceWithTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => {
    if (timer !== undefined) clearTimeout(timer);
  });
}

/** Race a non-critical promise against a fallback value, always clearing the timer on settle. */
export function raceWithFallback<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<T>((resolve) => {
    timer = setTimeout(() => resolve(fallback), ms);
  });
  return Promise.race([promise.catch(() => fallback), timeout]).finally(() => {
    if (timer !== undefined) clearTimeout(timer);
  });
}

export function useWebListings(opts?: { excludeHostId?: string | null }) {
  const excludeHostId = opts?.excludeHostId ?? null;
  const [listings, setListings] = useState<WebListing[]>([]);
  const [state, setState] = useState<LoadState>('idle');
  const [error, setError] = useState<string | null>(null);
  const reqSeqRef = useRef(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      reqSeqRef.current += 1; // invalidate any in-flight request on unmount
    };
  }, []);

  const load = useCallback(async () => {
    const seq = ++reqSeqRef.current;
    setState('loading');
    setError(null);
    try {
      const result = await raceWithTimeout(
        getListings({ pageSize: 50, excludeHostId }),
        10000,
        'Loading is taking longer than expected. Please try again.'
      );
      if (!mountedRef.current || seq !== reqSeqRef.current) return;
      const rows = result.data || [];
      // Rooms for rent (flag on): one batched read, bounded so a slow room fetch never stalls Explore.
      const roomsBy = ROOMS_FOR_RENT_ENABLED
        ? await raceWithFallback(fetchRoomsForListings(rows.map((r: any) => String(r.id))), 5000, {})
        : {};
      if (!mountedRef.current || seq !== reqSeqRef.current) return;
      const mapped = rows.map((r: any) => mapToWebListing(r, roomsBy[String(r.id)]));
      setListings(mapped);
      setState('ready');
      // Host identity row + live interest counts (Dec 27 2026): public/aggregate fields only, bounded so a slow lookup never stalls Explore.
      const [hosts, interestCounts] = await Promise.all([
        raceWithFallback(fetchListingHostPreviews(rows), 5000, {} as Record<string, any>),
        raceWithFallback(fetchListingInterestCounts(rows.map((r: any) => String(r.id))), 4000, {} as Record<string, number>),
      ]);
      if (!mountedRef.current || seq !== reqSeqRef.current) return;
      const hasHosts = Object.keys(hosts).length > 0;
      const hasCounts = Object.keys(interestCounts).length > 0;
      if (hasHosts || hasCounts) {
        const byListing = new Map<string, any>();
        if (hasHosts) {
          rows.forEach((r: any) => { const k = hostKeyOf(r); if (k && hosts[k]) byListing.set(String(r.id), hosts[k]); });
        }
        setListings((prev) =>
          prev.map((l) => {
            const nextHost = byListing.has(l.id) ? { ...(l.host || {}), ...byListing.get(l.id) } : l.host;
            const nextCount = typeof interestCounts[l.id] === 'number' ? interestCounts[l.id] : l.interestCount;
            if (nextHost === l.host && nextCount === l.interestCount) return l;
            return { ...l, host: nextHost, interestCount: nextCount };
          })
        );
      }
    } catch (e: any) {
      if (!mountedRef.current || seq !== reqSeqRef.current) return;
      setError(e?.message || 'Could not load listings');
      setState('error');
    }
  }, [excludeHostId]);

  useEffect(() => {
    load();
  }, [load]);

  return { listings, state, error, reload: load };
}
