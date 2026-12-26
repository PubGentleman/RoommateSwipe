import type { VerificationStatus, TrustScore } from '../types/models';

import { palette } from '../constants/tokens';
export function calculateTrustScore(
  verification: VerificationStatus | undefined,
  backgroundCheckStatus: string | undefined,
  avgRating: number | null | undefined,
  reviewCount: number | undefined,
  createdAt: string | undefined
): TrustScore {
  void backgroundCheckStatus; // kept in the signature for existing callers
  const govIdVerified = verification?.government_id?.verified === true;
  const breakdown = {
    phoneVerified: verification?.phone?.verified ? 15 : 0,
    idVerified: govIdVerified ? 40 : 0,
    socialVerified: verification?.social_media?.verified ? 10 : 0,
    // Legal no-license limits (row 14): Rhome runs no background check, so a "clear" status never adds points.
    backgroundCheck: 0,
    reviewScore: calculateReviewPoints(avgRating, reviewCount),
    accountAge: calculateAccountAgePoints(createdAt),
  };

  const overall = Object.values(breakdown).reduce((sum, v) => sum + v, 0);

  let level: TrustScore['level'] = 'unverified';
  let badgeColor = '#95A5A6';
  if (overall >= 80) { level = 'fully_trusted'; badgeColor = '#27AE60'; }
  else if (overall >= 65) { level = 'trusted'; badgeColor = '#2563EB'; }
  else if (overall >= 40) { level = 'verified'; badgeColor = palette.amber; }
  else if (overall >= 15) { level = 'basic'; badgeColor = '#F39C12'; }

  return { overall, breakdown, level, badgeColor };
}

function calculateReviewPoints(avgRating: number | null | undefined, count: number | undefined): number {
  if (!avgRating || !count || count === 0) return 0;
  if (count >= 5 && avgRating >= 4.0) return 10;
  if (count >= 3 && avgRating >= 3.5) return 7;
  if (count >= 1 && avgRating >= 3.0) return 4;
  return 2;
}

function calculateAccountAgePoints(createdAt: string | undefined): number {
  if (!createdAt) return 0;
  const months = (Date.now() - new Date(createdAt).getTime()) / (30 * 24 * 3600 * 1000);
  if (months >= 12) return 5;
  if (months >= 6) return 3;
  if (months >= 1) return 1;
  return 0;
}

export function getTrustLevelLabel(level: TrustScore['level']): string {
  switch (level) {
    case 'fully_trusted': return 'Phone, ID & social checked';
    case 'trusted': return 'Multiple checks done';
    case 'verified': return 'Some checks done';
    case 'basic': return 'Basic';
    default: return 'No checks yet';
  }
}
