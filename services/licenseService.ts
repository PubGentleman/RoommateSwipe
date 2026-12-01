/**
 * Client side of license verification. The authoritative gates are server-side
 * (migration 0700 triggers + consume_daily_action); these checks give a clear message early.
 */
import { supabase } from '../lib/supabase';
import {
  professionalActionAllowed, validateClaim, LICENSE_STATUS_COPY,
  type LicenseClaim, type StoredLicense, type GatedAction,
} from '../supabase/functions/_shared/license/index.ts';

export type MyLicense = Pick<StoredLicense, 'state' | 'licenseType' | 'licenseNumber' | 'status' | 'expiresOn' | 'checkedAt'>;

export async function getMyLicense(userId: string): Promise<MyLicense | null> {
  const { data } = await supabase.from('license_records')
    .select('state, license_type, license_number, status, expires_on, checked_at').eq('user_id', userId).maybeSingle();
  if (!data) return null;
  return { state: data.state, licenseType: data.license_type, licenseNumber: data.license_number, status: data.status, expiresOn: data.expires_on, checkedAt: data.checked_at };
}

export async function submitLicense(claim: LicenseClaim): Promise<{ status: StoredLicense['status']; outcome: string; failedChecks: string[]; expiresOn: string | null }> {
  const errs = validateClaim(claim);
  if (errs.length) throw Object.assign(new Error('Please complete the highlighted fields.'), { fields: errs });
  const { data, error } = await supabase.functions.invoke('verify-license', { body: claim });
  if (error) throw new Error(error.message || 'License check failed. Try again.');
  return data;
}

export const LICENSE_BLOCK_MESSAGE: Record<string, string> = {
  license_required: LICENSE_STATUS_COPY.none.body,
  license_pending: LICENSE_STATUS_COPY.manual_review.body,
  license_suspended: LICENSE_STATUS_COPY.suspended.body,
};

/** Throws a user-facing error if an agent/company can't do this yet. */
export async function assertLicensedFor(action: GatedAction, userId: string, hostType: string | null | undefined): Promise<void> {
  const ht = (hostType ?? '').toLowerCase();
  if (ht !== 'agent' && ht !== 'company') return;
  const rec = await getMyLicense(userId);
  const r = professionalActionAllowed(ht, rec, new Date());
  if (!r.ok) throw Object.assign(new Error(LICENSE_BLOCK_MESSAGE[r.reason!]), { code: r.reason, action });
}
