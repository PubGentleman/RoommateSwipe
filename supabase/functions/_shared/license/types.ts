/**
 * Real estate license verification — shared types (Errol's requirement, Nov 30 2026 6:01 PM ET).
 * Pure TypeScript: runs in Deno edge functions, node scripts and the Expo client.
 */
export type LicenseType = 'salesperson' | 'associate_broker' | 'broker' | 'brokerage';
export const LICENSE_TYPES: LicenseType[] = ['salesperson', 'associate_broker', 'broker', 'brokerage'];

/** What signup collects. Only number/status/expiry/checked-at are persisted (see migration 0700). */
export interface LicenseClaim {
  state: string;                 // 2-letter
  licenseType: LicenseType;
  licenseNumber: string;
  legalName: string;             // person: "First Last"; brokerage: the entity name
  sponsoringBrokerage?: string;  // required for salesperson
  representativeBroker?: string; // required for brokerage (NY: the representative broker)
}

export type VerificationOutcome =
  | 'verified'        // number + name + class match, unexpired, on the active list
  | 'mismatch'        // record found but name/class/sponsor disagrees
  | 'not_found'       // not on the issuing state's active list
  | 'expired'         // record found but expiration date has passed
  | 'manual_review'   // no automated provider for this state, or ambiguous
  | 'unavailable';    // provider down / data stale — never treated as a failure

export interface CheckDetail { field: 'number' | 'name' | 'class' | 'expiration' | 'sponsor' | 'representative_broker' | 'entity'; ok: boolean; note?: string }

export interface VerificationResult {
  outcome: VerificationOutcome;
  provider: string;
  checks: CheckDetail[];
  /** Normalized from the state's record (never the raw row). */
  licenseNumber: string;
  expiresOn: string | null;      // YYYY-MM-DD
  sourceStatus: 'active' | 'expired' | 'not_listed' | 'unknown';
  sourceUpdatedAt: string | null; // dataset freshness (ISO)
  sourceUrl: string | null;      // citation for the audit log
  reason?: string;
}

/** The minimum stored row (license_records). */
export interface StoredLicense {
  userId: string;
  state: string;
  licenseType: LicenseType;
  licenseNumber: string;
  status: 'pending' | 'verified' | 'manual_review' | 'rejected' | 'suspended';
  expiresOn: string | null;
  checkedAt: string;
}

export type FetchLike = (url: string, init?: { headers?: Record<string, string> }) => Promise<{ ok: boolean; status: number; json(): Promise<any> }>;

export interface ProviderContext { fetch: FetchLike; now: Date; appToken?: string }

export interface LicenseProvider {
  id: string;
  states: string[];
  verify(claim: LicenseClaim, ctx: ProviderContext): Promise<VerificationResult>;
  /** Nightly: re-check by number only (name/class were matched at signup). */
  recheck(rec: StoredLicense, ctx: ProviderContext): Promise<VerificationResult>;
}
