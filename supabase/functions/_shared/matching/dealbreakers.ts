import type { CanonicalDealbreaker, MatchProfile } from './profile.ts';
import { petFactsOfProfile } from './pets.ts';

export interface DealbreakerHit {
  /** Whose dealbreaker fired. */
  owner: 'a' | 'b';
  id: CanonicalDealbreaker;
}

/**
 * Does `other` violate one of `owner`'s dealbreakers?
 * Unknown data never fires (we only filter on what the person told us).
 * Drinking / drugs use self-reported in-home conduct only — never recovery
 * or health status (disability protections; see Legal memo).
 */
function violates(id: CanonicalDealbreaker, other: MatchProfile): boolean {
  switch (id) {
    case 'no_smoking_indoors':
      return other.smoking === 'yes';
    case 'no_pets':
      return other.petsOwn === true;
    case 'no_cats':
      return other.petsOwn === true && (petFactsOfProfile(other).kinds.includes('cat') || other.petType === 'cat');
    case 'no_dogs':
      return other.petsOwn === true && (petFactsOfProfile(other).kinds.includes('dog') || other.petType === 'dog');
    case 'no_overnight_guests':
      return other.guests === 3;
    case 'no_heavy_drinking':
      return other.drinking === 'heavy';
    case 'no_loud_music':
      return other.noise !== undefined && other.noise >= 5;
    case 'no_drugs':
      return other.drugsInHome === true;
  }
}

/** Mutual hard filter: returns the first dealbreaker hit in either direction, or null. */
export function findDealbreaker(a: MatchProfile, b: MatchProfile): DealbreakerHit | null {
  for (const id of a.dealbreakers) if (violates(id, b)) return { owner: 'a', id };
  for (const id of b.dealbreakers) if (violates(id, a)) return { owner: 'b', id };
  return null;
}

export function passesDealbreakers(a: MatchProfile, b: MatchProfile): boolean {
  return findDealbreaker(a, b) === null;
}

export const DEALBREAKER_LABELS: Record<CanonicalDealbreaker, string> = {
  no_smoking_indoors: 'smoking indoors',
  no_pets: 'pets',
  no_cats: 'cats',
  no_dogs: 'dogs',
  no_overnight_guests: 'frequent overnight guests',
  no_heavy_drinking: 'heavy drinking at home',
  no_loud_music: 'loud music',
  no_drugs: 'drug use at home',
};
