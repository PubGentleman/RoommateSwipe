/**
 * Badges show ONLY what was actually checked, one chip per check. There is no combined score, level or "trusted" label here,
 * and nothing in this file feeds matching or ranking (guarded by tests/verificationBadges.test.ts).
 * Legal (Nov 30 2026): "Badges show what was checked, not that a person is safe."
 *
 * Dec 15 2026 (verification-badges-1215): badges for OTHER people come only from server-trusted status
 * (services/verificationBadgeService.ts -> RPC get_verification_badges, draft 196), never from users.verification jsonb,
 * which older client builds could write. getVerificationBadges() below is kept for the verification screens' own status.
 */
export type VerificationBadge = { key: 'phone' | 'id' | 'selfie'; label: string; a11y: string };

export const PHONE_BADGE_LABEL = 'Phone verified';
export const ID_BADGE_LABEL = 'ID verified (identity only)';
export const ID_BADGE_LABEL_LONG = 'ID verified (identity only)';
export const SELFIE_BADGE_LABEL = 'Selfie matched to ID';

/** Server-trusted status for one person (from get_verification_badges). */
export type VerificationStatus = { phone: boolean; id: boolean; selfie: boolean };
export const NO_VERIFICATION: VerificationStatus = { phone: false, id: false, selfie: false };

type UserLike = { identity_verified?: boolean | null; selfie_verified?: boolean | null; verification?: any } | null | undefined;

export function getVerificationBadges(user: UserLike): VerificationBadge[] {
  if (!user) return [];
  const out: VerificationBadge[] = [];
  if (user.verification?.phone?.verified === true) out.push({ key: 'phone', label: PHONE_BADGE_LABEL, a11y: 'Phone number verified by text message' });
  if (user.identity_verified === true || user.verification?.government_id?.verified === true) out.push({ key: 'id', label: ID_BADGE_LABEL_LONG, a11y: 'Government ID verified. Identity only, not a background check' });
  if (user.selfie_verified === true || user.verification?.selfie?.verified === true) out.push({ key: 'selfie', label: SELFIE_BADGE_LABEL, a11y: 'Selfie matched to the photo on the ID' });
  return out;
}

/** Chips for a server-trusted status. */
export function badgesFromStatus(s: VerificationStatus | null | undefined): VerificationBadge[] {
  if (!s) return [];
  const out: VerificationBadge[] = [];
  if (s.phone === true) out.push({ key: 'phone', label: PHONE_BADGE_LABEL, a11y: 'Phone number verified by text message' });
  if (s.id === true) out.push({ key: 'id', label: 'ID verified', a11y: 'Government ID verified. Identity only, not a background check' });
  if (s.selfie === true) out.push({ key: 'selfie', label: SELFIE_BADGE_LABEL, a11y: 'Selfie matched to the photo on the ID' });
  return out;
}

/** "Verified" for the host filter and the renter Elite "verified" filter: phone OR ID checked (server-trusted). */
export function isVerifiedStatus(s: VerificationStatus | null | undefined): boolean {
  return !!s && (s.phone === true || s.id === true);
}

/** Row from get_verification_badges -> status. Anything that is not exactly true counts as not verified. */
export function statusFromBadgeRow(row: any): VerificationStatus {
  return {
    phone: row?.phone_verified === true,
    id: row?.id_verified === true,
    selfie: row?.selfie_verified === true,
  };
}
