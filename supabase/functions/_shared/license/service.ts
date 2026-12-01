/**
 * License verification service. Pure logic + provider registry; the Edge Functions
 * (verify-license, reverify-licenses, admin-license-review) and scripts/reverify-licenses.ts do I/O.
 */
import type { LicenseClaim, LicenseProvider, ProviderContext, StoredLicense, VerificationResult } from './types.ts';
import { LICENSE_TYPES } from './types.ts';
import { normLicenseNumber, todayET } from './normalize.ts';
import { nyDosProvider } from './nyDos.ts';
import { manualReviewProvider } from './manual.ts';

export const PROVIDERS: LicenseProvider[] = [nyDosProvider];

export function providerFor(state: string): LicenseProvider {
  return PROVIDERS.find((p) => p.states.includes(state.toUpperCase())) ?? manualReviewProvider;
}

export type ClaimError = 'state' | 'licenseType' | 'licenseNumber' | 'legalName' | 'sponsoringBrokerage' | 'representativeBroker';

export function validateClaim(c: Partial<LicenseClaim>): ClaimError[] {
  const e: ClaimError[] = [];
  if (!c.state || !/^[A-Z]{2}$/.test(c.state.toUpperCase())) e.push('state');
  if (!c.licenseType || !LICENSE_TYPES.includes(c.licenseType)) e.push('licenseType');
  if (!c.licenseNumber || normLicenseNumber(c.licenseNumber).length < 4) e.push('licenseNumber');
  if (!c.legalName || c.legalName.trim().length < 3) e.push('legalName');
  if (c.licenseType === 'salesperson' && !c.sponsoringBrokerage?.trim()) e.push('sponsoringBrokerage');
  if (c.licenseType === 'brokerage' && !c.representativeBroker?.trim()) e.push('representativeBroker');
  return e;
}

/** Signup: only an exact automated match is auto-verified; only a positively expired record is rejected. */
export function statusAfterSignup(r: VerificationResult): StoredLicense['status'] {
  if (r.outcome === 'verified') return 'verified';
  if (r.outcome === 'expired') return 'rejected';
  return 'manual_review';
}

export type RecheckAction = 'keep' | 'suspend' | 'restore' | 'review';

/**
 * Nightly: suspend only on positive evidence from a fresh source (expired, or gone from the active
 * list). Outages / stale data never suspend. Manual states: suspend once the stored expiry passes.
 */
export function recheckAction(rec: StoredLicense, r: VerificationResult, now: Date): RecheckAction {
  if (r.provider === 'manual_review') {
    if (rec.status === 'verified' && rec.expiresOn && rec.expiresOn < todayET(now)) return 'suspend';
    return 'keep';
  }
  if (r.outcome === 'unavailable') return 'keep';
  if (r.outcome === 'expired' || r.outcome === 'not_found') return rec.status === 'suspended' ? 'keep' : 'suspend';
  if (r.outcome === 'verified') return rec.status === 'suspended' ? 'restore' : 'keep';
  return 'review';
}

export async function verifyClaim(claim: LicenseClaim, ctx: ProviderContext): Promise<{ result: VerificationResult; status: StoredLicense['status'] }> {
  const result = await providerFor(claim.state).verify({ ...claim, state: claim.state.toUpperCase() }, ctx);
  return { result, status: statusAfterSignup(result) };
}

/** Mirrors public.license_is_active() in migration 0700. */
export function licenseActive(rec: Pick<StoredLicense, 'status' | 'expiresOn'> | null | undefined, now: Date): boolean {
  if (!rec || rec.status !== 'verified') return false;
  return !rec.expiresOn || rec.expiresOn >= todayET(now);
}

export type GatedAction = 'claim_group' | 'outreach' | 'create_listing';
export function professionalActionAllowed(hostType: string | null | undefined, rec: Pick<StoredLicense, 'status' | 'expiresOn'> | null | undefined, now: Date): { ok: boolean; reason?: string } {
  const ht = (hostType ?? '').toLowerCase();
  if (ht !== 'agent' && ht !== 'company') return { ok: true };
  if (licenseActive(rec, now)) return { ok: true };
  const s = rec?.status ?? 'none';
  return { ok: false, reason: s === 'suspended' ? 'license_suspended' : s === 'manual_review' || s === 'pending' ? 'license_pending' : 'license_required' };
}

/** Audit entry: no names, no raw state rows. */
export function auditEntry(userId: string, event: 'signup_check' | 'nightly_check' | 'admin_approve' | 'admin_reject' | 'suspend' | 'restore', r: VerificationResult | null, extra?: { actorId?: string; note?: string | null; fromStatus?: string; toStatus?: string }) {
  return {
    user_id: userId, event, provider: r?.provider ?? 'admin', outcome: r?.outcome ?? null,
    failed_checks: r ? r.checks.filter((c) => !c.ok).map((c) => c.field) : [],
    source_url: r?.sourceUrl ?? null, source_updated_at: r?.sourceUpdatedAt ?? null,
    actor_id: extra?.actorId ?? null, from_status: extra?.fromStatus ?? null, to_status: extra?.toStatus ?? null, note: extra?.note ?? null,
  };
}

export const LICENSE_STATUS_COPY: Record<StoredLicense['status'] | 'none', { title: string; body: string }> = {
  none: { title: 'License needed', body: 'Agents and brokerages need a verified, active real estate license before claiming groups, contacting renters or posting listings.' },
  pending: { title: 'Checking your license', body: 'We are checking your license with the state.' },
  verified: { title: 'License verified', body: 'Your license matched the state record and is active.' },
  manual_review: { title: 'In review', body: 'We could not match your license automatically. A person will check it with the state, usually within 2 business days.' },
  rejected: { title: 'Not verified', body: 'The state record shows this license is not active. Update your details or contact support.' },
  suspended: { title: 'Access paused', body: 'Your license no longer shows as active with the state, so group claims, outreach and new listings are paused. Renew or update it to restore access.' },
};

export function suspensionNotice(r: VerificationResult): { title: string; body: string } {
  return {
    title: 'Your license needs attention',
    body: r.outcome === 'expired'
      ? `The state record shows your license expired${r.expiresOn ? ` on ${r.expiresOn}` : ''}. Group claims, outreach and new listings are paused until it is renewed.`
      : 'Your license is no longer on the state’s active list. Group claims, outreach and new listings are paused. If this is a mistake, contact support.',
  };
}
