import { User } from '../types/models';
import { normalizeLegacyAmenity } from '../constants/amenities';
import { petFactsFromRow, listingPetCheck, PET_CONFLICT_CAP } from '../supabase/functions/_shared/matching/pets';
import { blendTransit, listingPoint, transitFitForListing, type TransitPrefsLite } from './transitFit';

export interface ListingMatchInput {
  price: number;
  bedrooms: number;
  neighborhood?: string;
  city?: string;
  amenities: string[];
  roomType?: string;
  availableFrom?: string;
  averageRating?: number;
  reviewCount?: number;
  hostBadge?: string | null;
  hostResponseRate?: number;
  daysListed?: number;
  photoCount?: number;
  /** For the transit part of the fit (25 of 100 when the renter set transit answers; see utils/transitFit.ts). */
  lat?: number;
  lng?: number;
  coordinates?: any;
  /** Pets (draft 171): the listing's pet rules and the pets that live in the home. A renter's pet against "no pets" caps the score. */
  petPolicy?: string | null;
  homePetKinds?: string[] | null;
  homePetsKnown?: boolean | null;
}

interface MatchScoreBreakdown {
  budget: number;
  location: number;
  amenities: number;
  quality: number;
  freshness: number;
  total: number;
}

/**
 * True when the renter's pet isn't allowed by the listing, or their allergy / "no pets" answer meets pets living there.
 * Pets bug (Dec 15 2026): For You added up to 40 behavior points on top of the 35 cap, so a no-pets listing could still show
 * as a top pick for a dog owner. Callers that pick "good matches" skip these listings.
 */
export function listingPetBlockedForUser(user: User, listing: Pick<ListingMatchInput, 'petPolicy' | 'homePetKinds' | 'homePetsKnown' | 'amenities'>): boolean {
  const pr = (user as any)?.profileData?.preferences ?? {};
  const c = listingPetCheck(
    petFactsFromRow({ pets: pr.pets, has_pets: pr.hasPets, pet_kinds: pr.petKinds, pets_okay: pr.petsOkay, pet_allergy: pr.petAllergy, service_animal: pr.serviceAnimal }),
    listing.petPolicy, { kinds: (listing.homePetKinds ?? null) as any, anyKnown: listing.homePetsKnown === true }, listing.amenities,
  );
  return c.status === 'blocked' || c.status === 'allergy_conflict';
}

export function calculateListingMatchScore(
  user: User,
  listing: ListingMatchInput,
  roommateCompatibility?: number,
  transit?: TransitPrefsLite,
): number {
  const breakdown = getMatchBreakdown(user, listing);
  // Pets are a dealbreaker-level factor: the renter's pet against the listing's pet rules, or their allergy against pets living in the home.
  // Service and support animals are never counted (they are a separate flag). Capped at 35 so a ruled-out place never ranks as a good match.
  const pr = (user as any)?.profileData?.preferences ?? {};
  const petCheck = listingPetCheck(
    petFactsFromRow({ pets: pr.pets, has_pets: pr.hasPets, pet_kinds: pr.petKinds, pets_okay: pr.petsOkay, pet_allergy: pr.petAllergy, service_animal: pr.serviceAnimal }),
    listing.petPolicy, { kinds: (listing.homePetKinds ?? null) as any, anyKnown: listing.homePetsKnown === true }, listing.amenities,
  );
  const petBlocked = petCheck.status === 'blocked' || petCheck.status === 'allergy_conflict';
  if (petBlocked) breakdown.total = Math.min(breakdown.total, PET_CONFLICT_CAP);
  if (transit) {
    // Transit is up to 25 of 100 points, only for the questions the renter answered; the other factors rescale to fill the rest.
    const fit = transitFitForListing(listingPoint({ lat: listing.lat, lng: listing.lng, coordinates: listing.coordinates, neighborhood: listing.neighborhood ?? null }), transit);
    breakdown.total = blendTransit(breakdown.total, fit);
  }
  // (the cap is re-applied on each return below)

  if (roommateCompatibility !== undefined && isRoommateSeekerUser(user)) {
    const blended = (breakdown.total * 0.6) + (roommateCompatibility * 0.4);
    return Math.round(petBlocked ? Math.min(blended, PET_CONFLICT_CAP) : blended);
  }

  return petBlocked ? Math.min(breakdown.total, PET_CONFLICT_CAP) : breakdown.total;
}

function isRoommateSeekerUser(user: User): boolean {
  const searchType =
    (user as any).profileData?.apartment_search_type ||
    (user as any).apartmentSearchType ||
    (user as any).apartment_search_type;
  return searchType === 'with_roommates' || searchType === 'have_group';
}

function getMatchBreakdown(user: User, listing: ListingMatchInput): MatchScoreBreakdown {
  const breakdown: MatchScoreBreakdown = {
    budget: 0,
    location: 0,
    amenities: 0,
    quality: 0,
    freshness: 0,
    total: 0,
  };

  const userBudget = (user as any).profileData?.budget || (user as any).budget;
  if (userBudget && listing.price) {
    const ratio = listing.price / userBudget;
    if (ratio <= 0.7) breakdown.budget = 30;
    else if (ratio <= 0.85) breakdown.budget = 28;
    else if (ratio <= 1.0) breakdown.budget = 25;
    else if (ratio <= 1.1) breakdown.budget = 15;
    else if (ratio <= 1.25) breakdown.budget = 8;
    else breakdown.budget = 2;
  } else {
    breakdown.budget = 15;
  }

  const preferredNeighborhoods =
    (user as any).preferred_neighborhoods ||
    [];
  const userCity = (user as any).profileData?.city || (user as any).city;
  const userNeighborhood = (user as any).profileData?.neighborhood || (user as any).neighborhood;

  if (preferredNeighborhoods.length > 0 && listing.neighborhood) {
    const listingArea = listing.neighborhood.toLowerCase().replace(/[^a-z0-9]/g, '_');
    const listingAreaRaw = listing.neighborhood.toLowerCase();
    const isPreferred = preferredNeighborhoods.some(
      (n: string) => {
        const normN = n.toLowerCase().replace(/[^a-z0-9]/g, '_');
        return listingArea.includes(normN) || normN.includes(listingArea)
          || listingAreaRaw.includes(n.toLowerCase()) || n.toLowerCase().includes(listingAreaRaw);
      }
    );
    if (isPreferred) {
      breakdown.location = 25;
    } else if (listing.city && userCity && listing.city.toLowerCase() === userCity.toLowerCase()) {
      breakdown.location = 12;
    } else {
      breakdown.location = 4;
    }
  } else if (userNeighborhood && listing.neighborhood) {
    const match = listing.neighborhood.toLowerCase().includes(userNeighborhood.toLowerCase());
    breakdown.location = match ? 25 : 10;
  } else if (userCity && listing.city) {
    breakdown.location = listing.city.toLowerCase() === userCity.toLowerCase() ? 15 : 5;
  } else {
    breakdown.location = 12;
  }

  const userAmenities =
    (user as any).amenityPreferences ||
    (user as any).amenity_preferences ||
    (user as any).profileData?.preferences?.amenities ||
    [];
  const userNiceToHaves =
    (user as any).niceToHaveAmenities ||
    (user as any).nice_to_have_amenities ||
    [];
  if (userAmenities.length > 0 && listing.amenities.length > 0) {
    const listingAmenityIds = listing.amenities.map((a: string) => normalizeLegacyAmenity(a));
    const matchCount = userAmenities.filter((pref: string) => {
      const prefId = normalizeLegacyAmenity(pref);
      return listingAmenityIds.includes(prefId);
    }).length;
    const matchPercent = matchCount / userAmenities.length;
    breakdown.amenities = Math.round(matchPercent * 20);

    if (userNiceToHaves.length > 0) {
      const niceMatchCount = userNiceToHaves.filter((pref: string) => {
        const prefId = normalizeLegacyAmenity(pref);
        return listingAmenityIds.includes(prefId);
      }).length;
      const niceBonus = Math.round((niceMatchCount / userNiceToHaves.length) * 5);
      breakdown.amenities = Math.min(20, breakdown.amenities + niceBonus);
    }
  } else {
    breakdown.amenities = 10;
  }

  if (listing.averageRating && listing.reviewCount && listing.reviewCount >= 3) {
    if (listing.averageRating >= 4.8) breakdown.quality += 6;
    else if (listing.averageRating >= 4.5) breakdown.quality += 5;
    else if (listing.averageRating >= 4.0) breakdown.quality += 3;
    else breakdown.quality += 1;
  } else {
    breakdown.quality += 2;
  }

  if (listing.hostBadge) breakdown.quality += 4;

  if (listing.hostResponseRate) {
    if (listing.hostResponseRate >= 90) breakdown.quality += 3;
    else if (listing.hostResponseRate >= 75) breakdown.quality += 2;
    else breakdown.quality += 1;
  }

  if (listing.photoCount) {
    if (listing.photoCount >= 5) breakdown.quality += 2;
    else if (listing.photoCount >= 3) breakdown.quality += 1;
  }

  if (listing.daysListed !== undefined) {
    if (listing.daysListed <= 3) breakdown.freshness = 10;
    else if (listing.daysListed <= 7) breakdown.freshness = 8;
    else if (listing.daysListed <= 14) breakdown.freshness = 6;
    else if (listing.daysListed <= 30) breakdown.freshness = 4;
    else if (listing.daysListed <= 60) breakdown.freshness = 2;
    else breakdown.freshness = 1;
  } else {
    breakdown.freshness = 5;
  }

  breakdown.total = Math.min(100,
    breakdown.budget +
    breakdown.location +
    breakdown.amenities +
    breakdown.quality +
    breakdown.freshness
  );

  return breakdown;
}
