/**
 * Pass 20: people sharing a whole unit. Uses the larger of the current member count and the listing's bedrooms (the
 * target group size Explore falls back to), so a 1-member group on a 2 BR $2,450 unit sees about $1,225/person,
 * matching Explore's "Your share $1,225" instead of the old min() that showed the full rent.
 */
export function groupShareDivisor(memberCount?: number | null, bedrooms?: number | null): number {
  const members = Number(memberCount) || 0;
  const beds = Number(bedrooms) || 0;
  return Math.max(1, members, beds);
}

