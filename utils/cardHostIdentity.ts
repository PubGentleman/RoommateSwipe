/**
 * Host identity for property cards (Dec 27 2026): public host fields only.
 * Never carries email, phone, income, credit, age or occupation, so landlord / agent / company cards can't leak
 * Fair Housing-sensitive host details.
 */
import { displayNameOf, safeInitials } from './displayName';

export interface CardHostIdentity {
  id?: string | null;
  name: string;
  avatarUrl?: string | null;
  hostType?: string | null;
  verified?: boolean;
  avgRating?: number | null;
  reviewCount?: number | null;
}

/** Public users columns read for the host row (no private PII). */
export const CARD_HOST_PUBLIC_SELECT =
  'id, display_name, first_name, avatar_url, host_type, company_name, license_verified, host_is_verified_agent, identity_verified, selfie_verified, host_avg_rating, host_review_count';

export function hostTypeBadgeLabel(hostType?: string | null, hostLivesIn?: boolean | null): string | null {
  const t = String(hostType ?? '').trim().toLowerCase();
  if (t === 'agent') return 'Agent';
  if (t === 'broker') return 'Broker';
  if (t === 'company' || t === 'property_management' || t === 'management') return 'Company';
  if (t === 'landlord') return 'Landlord';
  if (hostLivesIn === true) return 'Live-in Host';
  if (t === 'individual' || t === 'host' || !t) return 'Host';
  return 'Host';
}

export function hostInitials(name?: string | null): string {
  return safeInitials(name);
}

/** "★ 4.9 (12)" when rated, else null. */
export function formatHostRating(avg?: number | null, count?: number | null): string | null {
  const a = Number(avg);
  const c = Number(count);
  if (!Number.isFinite(a) || a <= 0) return null;
  if (count != null && (!Number.isFinite(c) || c <= 0)) return null;
  const base = '★ ' + a.toFixed(1);
  return Number.isFinite(c) && c > 0 ? `${base} (${Math.round(c)})` : base;
}

/** Build the card host identity from a public users row (+ listing fallbacks). */
export function cardHostFromRow(
  row: Record<string, any> | null | undefined,
  listing?: { host_name?: string | null; hostName?: string | null; average_rating?: number | null; review_count?: number | null } | null,
): CardHostIdentity | null {
  const r = row || {};
  const fallback = String(listing?.host_name ?? listing?.hostName ?? '').trim();
  const name = (row ? displayNameOf(r, '') : '') || fallback;
  if (!name) return null;
  const verified = r.license_verified === true || r.host_is_verified_agent === true || r.identity_verified === true || r.selfie_verified === true;
  const avg = r.host_avg_rating ?? listing?.average_rating ?? null;
  const count = r.host_review_count ?? listing?.review_count ?? null;
  return {
    id: r.id ?? null,
    name,
    avatarUrl: typeof r.avatar_url === 'string' && r.avatar_url.trim() ? r.avatar_url.trim() : null,
    hostType: r.host_type ?? null,
    verified,
    avgRating: avg != null && Number.isFinite(Number(avg)) ? Number(avg) : null,
    reviewCount: count != null && Number.isFinite(Number(count)) ? Number(count) : null,
  };
}

/** Photo list for card carousels: strings or {uri|url} objects, falling back to a single cover photo. */
export function normalizeCardPhotos(photos: unknown, fallback?: string | null): string[] {
  const out: string[] = [];
  const push = (p: any) => {
    const u = typeof p === 'string' ? p : p && typeof p === 'object' ? (p.uri ?? p.url) : null;
    if (typeof u === 'string' && u.trim() && !out.includes(u.trim())) out.push(u.trim());
  };
  if (Array.isArray(photos)) photos.forEach(push);
  else if (photos) push(photos);
  if (!out.length && fallback) push(fallback);
  return out;
}
