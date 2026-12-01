/**
 * FAKE FIXTURES — NOT REAL LICENSEES. Shaped like data.ny.gov SODA rows (yg7h-zjbf / nsde-gcv2)
 * so tests and the --fixtures script run with no network. Every name contains "FIXTURE" and
 * every number contains "FX" (or the 9-digit 9999… range) so they can't be mistaken for real records.
 */
import type { FetchLike, StoredLicense } from '../../../supabase/functions/_shared/license/types.ts';

export const FIXTURE_NOW = new Date('2026-11-30T23:30:00Z'); // 6:30 PM ET

export const FAKE_LICENSEES = [
  { license_number: '10FX0000001', license_holder_name: 'FIXTURE ALICE Q', license_type: 'REAL ESTATE SALESPERSON', license_expiration_date: '2027-06-30T00:00:00.000', business_name: 'FIXTURE REALTY LLC' },
  { license_number: '30FX0000002', license_holder_name: 'FIXTURE BOB', license_type: 'ASSOCIATE BROKER', license_expiration_date: '2028-01-15T00:00:00.000', business_name: 'FIXTURE REALTY LLC' },
  { license_number: '10FX0000003', license_holder_name: 'FIXTURE CAROL', license_type: 'REAL ESTATE SALESPERSON', license_expiration_date: '2026-11-29T00:00:00.000', business_name: 'FIXTURE REALTY LLC' }, // expired yesterday
  { license_number: '10FX0000004', license_holder_name: 'FIXTURE DANA', license_type: 'CORPORATE BROKER', license_expiration_date: '2027-09-01T00:00:00.000', business_name: 'FIXTURE REALTY LLC' }, // representative broker
];
export const FAKE_OFFICES = [
  { license_number: '999900001', license_type: 'REAL ESTATE PRINCIPAL OFFICE', business_name: 'FIXTURE REALTY LLC' },
];
export const FIXTURE_DATASET_UPDATED = Math.floor(new Date('2026-11-30T12:00:00Z').getTime() / 1000);

export interface FixtureOptions { fail?: boolean; staleDays?: number; removed?: string[] }

/** Minimal SODA emulator for the queries nyDos.ts makes. */
export function fixtureFetch(opts: FixtureOptions = {}): FetchLike & { calls: string[] } {
  const calls: string[] = [];
  const f = (async (url: string) => {
    calls.push(url);
    if (opts.fail) return { ok: false, status: 503, json: async () => ({}) };
    const u = new URL(url);
    const meta = u.pathname.match(/^\/api\/views\/([\w-]+)\.json$/);
    if (meta) return { ok: true, status: 200, json: async () => ({ id: meta[1], rowsUpdatedAt: FIXTURE_DATASET_UPDATED - (opts.staleDays ?? 0) * 86400 }) };
    const res = u.pathname.match(/^\/resource\/([\w-]+)\.json$/);
    if (!res) return { ok: false, status: 404, json: async () => ({}) };
    const rows = (res[1] === 'nsde-gcv2' ? FAKE_OFFICES : FAKE_LICENSEES).filter((r) => !(opts.removed ?? []).includes(r.license_number));
    const where = u.searchParams.get('$where') ?? '';
    const num = where.match(/upper\(license_number\) = '([^']+)'/);
    const biz = where.match(/upper\(business_name\) = '([^']+)'/);
    const types = [...where.matchAll(/'([A-Z ]+BROKER)'/g)].map((m) => m[1]);
    let out = rows as any[];
    if (num) out = out.filter((r) => r.license_number.toUpperCase() === num[1]);
    if (biz) out = out.filter((r) => r.business_name.toUpperCase() === biz[1]);
    if (biz && types.length) out = out.filter((r) => types.includes(r.license_type));
    return { ok: true, status: 200, json: async () => out };
  }) as FetchLike & { calls: string[] };
  f.calls = calls;
  return f;
}

export const FIXTURE_RECORDS: StoredLicense[] = [
  { userId: 'fx-user-alice', state: 'NY', licenseType: 'salesperson', licenseNumber: '10FX0000001', status: 'verified', expiresOn: '2027-06-30', checkedAt: '2026-11-29T06:15:00Z' },
  { userId: 'fx-user-carol', state: 'NY', licenseType: 'salesperson', licenseNumber: '10FX0000003', status: 'verified', expiresOn: '2026-11-29', checkedAt: '2026-11-29T06:15:00Z' },
  { userId: 'fx-user-erin', state: 'NY', licenseType: 'salesperson', licenseNumber: '10FX0000005', status: 'verified', expiresOn: '2027-03-01', checkedAt: '2026-11-29T06:15:00Z' }, // gone from active list
  { userId: 'fx-user-frank', state: 'TX', licenseType: 'broker', licenseNumber: 'FX-777', status: 'verified', expiresOn: '2026-10-31', checkedAt: '2026-11-29T06:15:00Z' }, // manual state, expiry passed
  { userId: 'fx-user-bob', state: 'NY', licenseType: 'associate_broker', licenseNumber: '30FX0000002', status: 'suspended', expiresOn: '2028-01-15', checkedAt: '2026-11-29T06:15:00Z' }, // renewed → restore
];
