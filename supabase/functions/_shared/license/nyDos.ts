/**
 * New York provider — NY Department of State, Division of Licensing Services, open data on
 * data.ny.gov (Socrata SODA API). Researched Nov 30 2026 (box network; metadata read live):
 *
 *  • yg7h-zjbf  "Active Real Estate Salespersons and Brokers"
 *      https://data.ny.gov/resource/yg7h-zjbf.json   (metadata: https://data.ny.gov/api/views/yg7h-zjbf.json)
 *      fields: license_number, license_holder_name ("LAST FIRST M"), license_type,
 *              license_expiration_date (floating timestamp), business_name (sponsoring firm),
 *              business_address_1/2, business_city, business_state, business_zip, county
 *      license_type values (live $group count): REAL ESTATE SALESPERSON 76,352; ASSOCIATE BROKER 15,945;
 *              INDIVIDUAL BROKER 9,038; LIMITED LIABILITY BROKER 8,214; CORPORATE BROKER 7,341;
 *              TRADENAME BROKER 1,861; PARTNERSHIP BROKER 126; plus REAL ESTATE PRINCIPAL/BRANCH OFFICE rows.
 *              A CORPORATE/LLC/PARTNERSHIP/TRADENAME BROKER row is the firm's representative broker:
 *              holder = the person, business_name = the firm.
 *  • nsde-gcv2  "Active Real Estate Offices"
 *      https://data.ny.gov/resource/nsde-gcv2.json
 *      same field names; license_type REAL ESTATE PRINCIPAL OFFICE | REAL ESTATE BRANCH OFFICE;
 *      business_name = the brokerage; license_number = the office license; office rows carry NO
 *      expiration date (the representative broker's expiry is used).
 *
 * Both datasets list ACTIVE licenses only: expired, suspended, revoked or inactive licenses are
 * simply absent, so "not listed" can't tell those apart (signup → manual review; nightly → suspend).
 * Freshness = dataset rowsUpdatedAt; if stale, nobody is suspended (outcome 'unavailable').
 */
import type { CheckDetail, LicenseClaim, LicenseProvider, ProviderContext, StoredLicense, VerificationResult } from './types.ts';
import { entityNameMatches, isoDate, normLicenseNumber, personNameMatches, todayET } from './normalize.ts';

export const NY_DATASETS = {
  licensees: { id: 'yg7h-zjbf', name: 'Active Real Estate Salespersons and Brokers' },
  offices: { id: 'nsde-gcv2', name: 'Active Real Estate Offices' },
} as const;
export const NY_BASE = 'https://data.ny.gov';
export const NY_MAX_STALENESS_DAYS = 7;

export const NY_CLASS: Record<LicenseClaim['licenseType'], string[]> = {
  salesperson: ['REAL ESTATE SALESPERSON'],
  associate_broker: ['ASSOCIATE BROKER'],
  broker: ['INDIVIDUAL BROKER', 'CORPORATE BROKER', 'LIMITED LIABILITY BROKER', 'PARTNERSHIP BROKER', 'TRADENAME BROKER'],
  brokerage: ['REAL ESTATE PRINCIPAL OFFICE', 'REAL ESTATE BRANCH OFFICE'],
};
export const REPRESENTATIVE_CLASSES = ['CORPORATE BROKER', 'LIMITED LIABILITY BROKER', 'PARTNERSHIP BROKER', 'TRADENAME BROKER'];

export interface NyRow { license_number?: string; license_holder_name?: string; license_type?: string; license_expiration_date?: string; business_name?: string }

const soql = (s: string) => s.replace(/'/g, "''");

export function nyResourceUrl(dataset: string, where: string, limit = 50): string {
  const p = new URLSearchParams({ $where: where, $limit: String(limit) });
  return `${NY_BASE}/resource/${dataset}.json?${p.toString()}`;
}

async function getJson(ctx: ProviderContext, url: string): Promise<any> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (ctx.appToken) headers['X-App-Token'] = ctx.appToken; // optional free Socrata app token; never logged
  const r = await ctx.fetch(url, { headers });
  if (!r.ok) throw new Error(`data.ny.gov HTTP ${r.status}`);
  return r.json();
}

export async function nyDatasetUpdatedAt(ctx: ProviderContext, dataset: string): Promise<Date | null> {
  const meta = await getJson(ctx, `${NY_BASE}/api/views/${dataset}.json`);
  return typeof meta?.rowsUpdatedAt === 'number' ? new Date(meta.rowsUpdatedAt * 1000) : null;
}

function base(claim: { licenseNumber: string }, extra: Partial<VerificationResult>): VerificationResult {
  return { outcome: 'unavailable', provider: 'ny_dos_open_data', checks: [], licenseNumber: normLicenseNumber(claim.licenseNumber), expiresOn: null, sourceStatus: 'unknown', sourceUpdatedAt: null, sourceUrl: null, ...extra };
}
const byNumber = (rows: NyRow[], n: string) => rows.filter((r) => normLicenseNumber(r.license_number ?? '') === n);
const stale = (u: Date | null, now: Date) => !u || (now.getTime() - u.getTime()) / 86400000 > NY_MAX_STALENESS_DAYS;

export const nyDosProvider: LicenseProvider = {
  id: 'ny_dos_open_data',
  states: ['NY'],

  async verify(claim: LicenseClaim, ctx: ProviderContext): Promise<VerificationResult> {
    const num = normLicenseNumber(claim.licenseNumber);
    if (!num) return base(claim, { outcome: 'mismatch', reason: 'license number missing', checks: [{ field: 'number', ok: false }] });
    const isBrokerage = claim.licenseType === 'brokerage';
    const dataset = isBrokerage ? NY_DATASETS.offices.id : NY_DATASETS.licensees.id;
    const url = nyResourceUrl(dataset, `upper(license_number) = '${soql(claim.licenseNumber.trim().toUpperCase())}'`);
    let updated: Date | null = null;
    let rows: NyRow[];
    try {
      updated = await nyDatasetUpdatedAt(ctx, dataset);
      rows = byNumber(await getJson(ctx, url), num);
    } catch (e) {
      return base(claim, { outcome: 'unavailable', reason: String((e as Error).message), sourceUrl: url });
    }
    const common = { sourceUpdatedAt: updated?.toISOString() ?? null, sourceUrl: url };
    if (stale(updated, ctx.now)) return base(claim, { ...common, outcome: 'unavailable', reason: 'state dataset is stale' });
    if (rows.length === 0) {
      return base(claim, { ...common, outcome: 'not_found', sourceStatus: 'not_listed', checks: [{ field: 'number', ok: false, note: 'not on the active list' }], reason: 'Not on the NY DOS active list (expired, inactive, suspended, or a typo).' });
    }
    const checks: CheckDetail[] = [{ field: 'number', ok: true }];
    const classOk = rows.filter((r) => NY_CLASS[claim.licenseType].includes((r.license_type ?? '').toUpperCase()));
    checks.push({ field: 'class', ok: classOk.length > 0, note: classOk.length ? undefined : `state says ${rows[0].license_type}` });
    const cand = classOk[0] ?? rows[0];
    let expiresOn = isoDate(cand.license_expiration_date);
    let unexpired = expiresOn ? expiresOn >= todayET(ctx.now) : true; // no date (office rows): on the active list
    const expIdx = checks.push({ field: 'expiration', ok: unexpired, note: expiresOn ?? 'active list (no date)' }) - 1;

    if (isBrokerage) {
      checks.push({ field: 'entity', ok: entityNameMatches(claim.legalName, cand.business_name ?? '') });
      let repOk = false;
      if (claim.representativeBroker) {
        try {
          const repUrl = nyResourceUrl(NY_DATASETS.licensees.id, `upper(business_name) = '${soql((cand.business_name ?? '').toUpperCase())}' AND license_type in(${REPRESENTATIVE_CLASSES.map((c) => `'${c}'`).join(',')})`);
          const reps: NyRow[] = await getJson(ctx, repUrl);
          const rep = reps.find((r) => personNameMatches(claim.representativeBroker!, r.license_holder_name ?? ''));
          repOk = !!rep;
          const repExp = isoDate(rep?.license_expiration_date);
          if (repExp && !expiresOn) {
            expiresOn = repExp; unexpired = repExp >= todayET(ctx.now);
            checks[expIdx] = { field: 'expiration', ok: unexpired, note: `${repExp} (representative broker)` };
          }
        } catch { /* leave false → manual review */ }
      }
      checks.push({ field: 'representative_broker', ok: repOk, note: claim.representativeBroker ? undefined : 'not provided' });
    } else {
      checks.push({ field: 'name', ok: personNameMatches(claim.legalName, cand.license_holder_name ?? '') });
      if (claim.licenseType === 'salesperson') {
        const sp = claim.sponsoringBrokerage ? entityNameMatches(claim.sponsoringBrokerage, cand.business_name ?? '') : false;
        checks.push({ field: 'sponsor', ok: sp, note: sp ? undefined : 'sponsoring brokerage differs or missing' });
      }
    }
    const outcome = !unexpired ? 'expired' : checks.every((c) => c.ok) ? 'verified' : 'mismatch';
    return { ...base(claim, common), outcome, checks, expiresOn, sourceStatus: unexpired ? 'active' : 'expired' };
  },

  async recheck(rec: StoredLicense, ctx: ProviderContext): Promise<VerificationResult> {
    const num = normLicenseNumber(rec.licenseNumber);
    const dataset = rec.licenseType === 'brokerage' ? NY_DATASETS.offices.id : NY_DATASETS.licensees.id;
    const url = nyResourceUrl(dataset, `upper(license_number) = '${soql(rec.licenseNumber.trim().toUpperCase())}'`);
    let updated: Date | null = null;
    let rows: NyRow[];
    try {
      updated = await nyDatasetUpdatedAt(ctx, dataset);
      rows = byNumber(await getJson(ctx, url), num).filter((r) => NY_CLASS[rec.licenseType].includes((r.license_type ?? '').toUpperCase()));
    } catch (e) {
      return base(rec, { outcome: 'unavailable', reason: String((e as Error).message), sourceUrl: url });
    }
    const common = { sourceUpdatedAt: updated?.toISOString() ?? null, sourceUrl: url };
    if (stale(updated, ctx.now)) return base(rec, { ...common, outcome: 'unavailable', reason: 'state dataset is stale or has no freshness date' });
    if (rows.length === 0) return base(rec, { ...common, outcome: 'not_found', sourceStatus: 'not_listed', reason: 'No longer on the NY DOS active list.' });
    const expiresOn = isoDate(rows[0].license_expiration_date) ?? (rec.licenseType === 'brokerage' ? rec.expiresOn : null);
    const unexpired = expiresOn ? expiresOn >= todayET(ctx.now) : true;
    return { ...base(rec, common), outcome: unexpired ? 'verified' : 'expired', expiresOn, sourceStatus: unexpired ? 'active' : 'expired', checks: [{ field: 'number', ok: true }, { field: 'expiration', ok: unexpired, note: expiresOn ?? undefined }] };
  },
};
