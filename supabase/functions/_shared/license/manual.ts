import type { LicenseClaim, LicenseProvider, ProviderContext, StoredLicense, VerificationResult } from './types.ts';
import { normLicenseNumber } from './normalize.ts';
import { stateLookup } from './states.ts';

/** Every state without an automated provider: queue for a human, never auto-approve. */
export const manualReviewProvider: LicenseProvider = {
  id: 'manual_review',
  states: ['*'],
  async verify(claim: LicenseClaim, _ctx: ProviderContext): Promise<VerificationResult> {
    const s = stateLookup(claim.state);
    return {
      outcome: 'manual_review', provider: 'manual_review', checks: [], licenseNumber: normLicenseNumber(claim.licenseNumber),
      expiresOn: null, sourceStatus: 'unknown', sourceUpdatedAt: null, sourceUrl: s?.sources[s.sources.length - 1]?.url ?? null,
      reason: s ? `Manual check against ${s.regulator}` : 'State not in the supported list — manual check',
    };
  },
  async recheck(rec: StoredLicense, _ctx: ProviderContext): Promise<VerificationResult> {
    // Manual states: suspend when the stored expiry passes (see recheckAction); otherwise keep.
    return { outcome: 'manual_review', provider: 'manual_review', checks: [], licenseNumber: rec.licenseNumber, expiresOn: rec.expiresOn, sourceStatus: 'unknown', sourceUpdatedAt: null, sourceUrl: null };
  },
};
