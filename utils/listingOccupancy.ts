/**
 * Existing-roommate / current-occupant limits for the host listing wizard.
 * Rule: at least 1 room must stay available for renters.
 *  - Individual host: rooms available = bedrooms - (host lives in ? 1 : 0) - existing roommates
 *  - Professional host "Current Occupants": rooms available = bedrooms - occupants
 */
export function maxExistingRoommates(bedrooms: number, hostLivesIn: boolean, professional = false): number {
  const reservedForHost = !professional && hostLivesIn ? 1 : 0;
  return Math.max(0, (Number(bedrooms) || 0) - reservedForHost - 1);
}

export function nextExistingRoommates(current: number, bedrooms: number, hostLivesIn: boolean, professional = false): number {
  return Math.min(maxExistingRoommates(bedrooms, hostLivesIn, professional), Math.max(0, current) + 1);
}

export function prevExistingRoommates(current: number): number {
  return Math.max(0, (Number(current) || 0) - 1);
}

/** Clamp an existing count down when bedrooms drop or the host starts living in the unit. */
export function clampExistingRoommates(current: number, bedrooms: number, hostLivesIn: boolean, professional = false): number {
  return Math.max(0, Math.min(current, maxExistingRoommates(bedrooms, hostLivesIn, professional)));
}

export function isAtExistingRoommatesCap(current: number, bedrooms: number, hostLivesIn: boolean, professional = false): boolean {
  return current >= maxExistingRoommates(bedrooms, hostLivesIn, professional);
}

/** Inline hint shown when the + button is disabled at the cap. */
export function existingRoommatesCapHint(
  bedrooms: number,
  hostLivesIn: boolean,
  professional = false,
  maxBedrooms = 6,
): string {
  const who = professional ? 'current occupants' : 'existing roommates';
  const br = Number(bedrooms) || 0;
  const noun = `${br} bedroom${br === 1 ? '' : 's'}`;
  if (!professional && hostLivesIn) {
    if (br >= maxBedrooms) {
      return `With ${noun} and you living here, there's no room left for ${who} (at least 1 room must stay available).`;
    }
    return `Add more bedrooms to add ${who}. With ${noun} and you living here, at least 1 room must stay available.`;
  }
  if (br >= maxBedrooms) {
    return `With ${noun}, there's no room left for ${who} (at least 1 room must stay available).`;
  }
  return `Add more bedrooms to add ${who} (at least 1 room must stay available). You have ${noun}.`;
}
