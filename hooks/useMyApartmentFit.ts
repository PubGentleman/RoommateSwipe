/**
 * The signed-in renter's apartment fit for any listing (utils/apartmentFit.ts). Reads ONLY the renter's own rows
 * (get_my_profile / get_my_user) and their own private commute (useMyTransit); the score is computed here, on their device,
 * and never stored or sent. Hosts (in host mode), agents, companies and signed-out visitors get nothing.
 * No AI, no paid API.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { fetchMyProfileRow, fetchMyUserRow } from '../lib/publicColumns';
import { useMyTransit } from './useMyTransit';
import { transitForCard } from '../utils/transitFit';
import { fitNeedsFromProfile, scoreApartmentFit, type FitListing, type FitNeeds, type FitResult } from '../utils/apartmentFit';
import { resolveAppRole } from '../utils/roleAccess';
import { lifestyleFromRow } from '../supabase/functions/_shared/matching/idealRenter';

let cache: { at: number; uid: string; needs: FitNeeds } | null = null;
const listeners = new Set<() => void>();
/** Call after the renter saves their preferences: mounted cards re-read their own needs. */
export const resetMyApartmentFitCache = () => { cache = null; listeners.forEach((f) => f()); };

/** Listing facts the scorer needs, from a raw listings row or a mapped Property (both shapes accepted). */
export function fitListingOf(l: any): FitListing {
  return {
    rent: l?.rent ?? l?.price ?? null,
    roomType: l?.roomTypeRaw ?? l?.room_type ?? l?.roomType ?? null,
    listingType: l?.listing_type ?? l?.listingType ?? null,
    bedrooms: l?.bedroomsNum ?? l?.bedrooms ?? null,
    availableDate: l?.availableDate ?? l?.available_date ?? null,
    neighborhood: l?.transitNeighborhood ?? l?.neighborhood ?? null,
    petPolicy: l?.petPolicy ?? l?.pet_policy ?? null,
    homePetKinds: l?.homePetKinds ?? l?.home_pet_kinds ?? null,
    amenities: Array.isArray(l?.amenityIds) ? l.amenityIds : Array.isArray(l?.amenities) ? l.amenities : null,
    leaseTerm: l?.leaseTerm ?? l?.lease_term ?? null,
    walkScore: l?.walkScore ?? l?.walk_score ?? null,
    transitScore: l?.transitScore ?? l?.transit_score ?? null,
    // Matching gaps (draft 193): lease terms offered + ideal-renter preferences (null until the columns exist / are selected).
    leaseTermsOffered: l?.leaseTermsOffered ?? l?.lease_terms_offered ?? null,
    idealRenterPrefs: l?.idealRenterPrefs ?? l?.ideal_renter_prefs ?? null,
    hostLivesIn: l?.hostLivesIn ?? l?.host_lives_in ?? null,
    // Rooms for rent (draft 195): callers attach the listing's room rows as l.rooms when ROOMS_FOR_RENT_ENABLED is on.
    rooms: Array.isArray(l?.rooms) && l.rooms.length ? l.rooms : null,
  };
}

export interface MyApartmentFit {
  /** True for a renter-mode viewer once their own needs have loaded. */
  enabled: boolean;
  needs: FitNeeds | null;
  /** null when the viewer isn't a renter (render nothing). */
  fitFor: (listing: any) => FitResult | null;
}

export function useMyApartmentFit(): MyApartmentFit {
  const { user } = useAuth() as any;
  const myTransit = useMyTransit();
  const isRenter = !!user?.id && resolveAppRole(user) === 'renter';
  const [needs, setNeeds] = useState<FitNeeds | null>(cache && user?.id && cache.uid === user.id ? cache.needs : null);
  const [version, setVersion] = useState(0);
  useEffect(() => { const f = () => setVersion((v) => v + 1); listeners.add(f); return () => { listeners.delete(f); }; }, []);

  useEffect(() => {
    if (!isRenter) { setNeeds(null); return; }
    if (cache && cache.uid === user.id && Date.now() - cache.at < 60000) { setNeeds(cache.needs); return; }
    let cancelled = false;
    (async () => {
      try {
        const [p, u] = await Promise.all([fetchMyProfileRow(), fetchMyUserRow()]);
        // The renter's own lifestyle answers ride along for the listing's ideal-renter preferences (own row, on this device only).
        const n = { ...fitNeedsFromProfile(p?.data ?? null, u?.data ?? null), lifestyle: lifestyleFromRow(p?.data ?? null) };
        cache = { at: Date.now(), uid: user.id, needs: n };
        if (!cancelled) setNeeds(n);
      } catch { /* leave null: no score shown */ }
    })();
    return () => { cancelled = true; };
  }, [version, isRenter, user?.id, user?.profileData?.budget_max, user?.profileData?.move_in_date, user?.profileData?.budget, user?.profileData?.moveInDate, user?.profileData?.leaseDuration, user?.profileData?.apartment_search_type, user?.profileData?.listing_type_preference]);

  const fitFor = useCallback((l: any): FitResult | null => {
    if (!isRenter || !needs || !l) return null;
    const fl = fitListingOf(l);
    const t = transitForCard({ lat: l.lat ?? l.coordinates?.lat, lng: l.lng ?? l.coordinates?.lng, coordinates: l.coordinates, neighborhood: fl.neighborhood, transitInfo: l.transitInfo ?? l.transit_info }, myTransit);
    const commute = myTransit.dest && myTransit.maxCommuteMin ? { minutes: t.commuteMin, maxMinutes: myTransit.maxCommuteMin, approx: t.commuteApprox } : null;
    return scoreApartmentFit(needs, fl, commute);
  }, [isRenter, needs, myTransit]);

  return useMemo(() => ({ enabled: isRenter && !!needs, needs, fitFor }), [isRenter, needs, fitFor]);
}
