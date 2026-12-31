import { vi as batch8Vi } from 'vitest';
batch8Vi.mock('@expo/vector-icons', () => import('./mocks/vectorIcons'));
/** License verification: NY DOS open-data provider against fake fixtures (no network), signup + nightly rules, gating. */
import { describe, it, expect } from 'vitest';
import { fixtureFetch, FIXTURE_NOW, FIXTURE_RECORDS } from './fixtures/license/nyFixtures';
import { verifyClaim, validateClaim, recheckAction, professionalActionAllowed, licenseActive, auditEntry, providerFor } from '../supabase/functions/_shared/license/service.ts';
import { reverifyAll, type LicenseStore } from '../supabase/functions/_shared/license/runner.ts';
import { personNameMatches, normLicenseNumber } from '../supabase/functions/_shared/license/normalize.ts';
import type { LicenseClaim, StoredLicense } from '../supabase/functions/_shared/license/types.ts';

const ctx = (o = {}) => ({ fetch: fixtureFetch(o), now: FIXTURE_NOW });
const alice: LicenseClaim = { state: 'NY', licenseType: 'salesperson', licenseNumber: '10fx0000001', legalName: 'Alice Fixture', sponsoringBrokerage: 'Fixture Realty LLC' };

describe('signup verification (NY DOS, fixtures)', () => {
  it('exact match → verified, cites the dataset', async () => {
    const { result, status } = await verifyClaim(alice, ctx());
    expect(result.outcome).toBe('verified');
    expect(status).toBe('verified');
    expect(result.expiresOn).toBe('2027-06-30');
    expect(result.sourceUrl).toContain('data.ny.gov');
  });
  it('name mismatch → manual review (never auto-reject)', async () => {
    const r = await verifyClaim({ ...alice, legalName: 'Zed Nobody' }, ctx());
    expect(r.result.outcome).toBe('mismatch');
    expect(r.status).toBe('manual_review');
  });
  it('wrong license class → not verified', async () => {
    const r = await verifyClaim({ ...alice, licenseType: 'associate_broker', sponsoringBrokerage: undefined }, ctx());
    expect(r.status).not.toBe('verified');
  });
  it('expired record → rejected', async () => {
    const r = await verifyClaim({ ...alice, licenseNumber: '10FX0000003', legalName: 'Carol Fixture' }, ctx());
    expect(r.result.outcome).toBe('expired');
    expect(r.status).toBe('rejected');
  });
  it('unknown number → not_found → manual review', async () => {
    const r = await verifyClaim({ ...alice, licenseNumber: '10FX9999999' }, ctx());
    expect(r.result.outcome).toBe('not_found');
    expect(r.status).toBe('manual_review');
  });
  it('provider outage or stale data → unavailable → manual review, not failure', async () => {
    expect((await verifyClaim(alice, ctx({ fail: true }))).result.outcome).toBe('unavailable');
    expect((await verifyClaim(alice, ctx({ staleDays: 10 }))).result.outcome).toBe('unavailable');
    expect((await verifyClaim(alice, ctx({ fail: true }))).status).toBe('manual_review');
  });
  it('states without an automated source go to manual review', async () => {
    expect(providerFor('TX').id).toBe('manual_review');
    expect((await verifyClaim({ ...alice, state: 'TX' }, ctx())).status).toBe('manual_review');
  });
  it('claim validation requires sponsor for salespeople and representative broker for brokerages', () => {
    expect(validateClaim({ ...alice, sponsoringBrokerage: '' })).toContain('sponsoringBrokerage');
    expect(validateClaim({ state: 'NY', licenseType: 'brokerage', licenseNumber: '999900001', legalName: 'Fixture Realty LLC' })).toContain('representativeBroker');
    expect(validateClaim(alice)).toEqual([]);
  });
  it('normalizers', () => {
    expect(normLicenseNumber(' 10-fx 0000001 ')).toBe('10FX0000001');
    expect(personNameMatches('Alice Fixture', 'FIXTURE ALICE Q')).toBe(true);
  });
});

describe('nightly re-check', () => {
  function memStore(records: StoredLicense[]) {
    const updates: any[] = [], audits: any[] = [], reviews: any[] = [], notices: any[] = [];
    const store: LicenseStore = {
      listForRecheck: async () => records,
      updateStatus: async (u, p) => { updates.push({ u, ...p }); },
      appendAudit: async (e) => { audits.push(e); },
      enqueueReview: async (r) => { reviews.push(r.userId); },
      notify: async (u, t) => { notices.push({ u, t }); },
    };
    return { store, updates, audits, reviews, notices };
  }
  it('suspends expired / delisted / manual-state-expired, restores renewed, keeps active', async () => {
    const m = memStore(FIXTURE_RECORDS);
    const sum = await reverifyAll(m.store, ctx());
    const byUser = Object.fromEntries(m.updates.map((u) => [u.u, u.status]));
    expect(byUser['fx-user-carol']).toBe('suspended');
    expect(byUser['fx-user-erin']).toBe('suspended');
    expect(byUser['fx-user-frank']).toBe('suspended');
    expect(byUser['fx-user-bob']).toBe('verified');
    expect(byUser['fx-user-alice']).toBeUndefined();
    expect(sum).toMatchObject({ checked: 5, suspended: 3, restored: 1 });
    expect(m.notices.length).toBe(4);
    for (const a of m.audits) expect(JSON.stringify(a)).not.toMatch(/FIXTURE (ALICE|CAROL|BOB)/);
  });
  it('an outage never suspends anyone', async () => {
    const m = memStore(FIXTURE_RECORDS.filter((r) => r.state === 'NY'));
    const sum = await reverifyAll(m.store, ctx({ fail: true }));
    expect(sum.suspended).toBe(0);
    expect(m.updates.filter((u) => u.status === 'suspended')).toEqual([]);
  });
  it('recheckAction table', () => {
    const rec = FIXTURE_RECORDS[0];
    const base = { provider: 'ny_dos', checks: [], licenseNumber: rec.licenseNumber, expiresOn: null, sourceStatus: 'unknown' as const, sourceUpdatedAt: null, sourceUrl: null };
    expect(recheckAction(rec, { ...base, outcome: 'unavailable' }, FIXTURE_NOW)).toBe('keep');
    expect(recheckAction(rec, { ...base, outcome: 'mismatch' }, FIXTURE_NOW)).toBe('review');
  });
});

describe('gating', () => {
  it('agents/companies need an active verified license; individuals do not', () => {
    const v = { status: 'verified' as const, expiresOn: '2027-01-01' };
    expect(professionalActionAllowed('agent', v, FIXTURE_NOW).ok).toBe(true);
    expect(professionalActionAllowed('company', null, FIXTURE_NOW)).toEqual({ ok: false, reason: 'license_required' });
    expect(professionalActionAllowed('agent', { status: 'suspended', expiresOn: null }, FIXTURE_NOW).reason).toBe('license_suspended');
    expect(professionalActionAllowed('agent', { status: 'manual_review', expiresOn: null }, FIXTURE_NOW).reason).toBe('license_pending');
    expect(professionalActionAllowed('individual', null, FIXTURE_NOW).ok).toBe(true);
    expect(licenseActive({ status: 'verified', expiresOn: '2026-11-29' }, FIXTURE_NOW)).toBe(false);
  });
  it('audit entries carry no names or raw rows', () => {
    const e = auditEntry('u1', 'admin_approve', null, { actorId: 'admin', fromStatus: 'manual_review', toStatus: 'verified' });
    expect(Object.keys(e)).not.toContain('legal_name');
  });
});

// UI render checks (react-dom/server via react-native-web)
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ThemeProvider } from '../contexts/ThemeContext';
import { LicenseVerificationScreen } from '../screens/shared/LicenseVerificationScreen';
import { LicenseReviewQueueScreen } from '../screens/admin/LicenseReviewQueueScreen';

describe('license screens render', () => {
  it('verification form shows status copy, type radios and the manual-state note', () => {
    const html = renderToStaticMarkup(React.createElement(ThemeProvider as any, { initialPreference: 'dark' },
      React.createElement(LicenseVerificationScreen, { onSubmit: async () => ({ status: 'verified' as const, failedChecks: [], expiresOn: null }), initial: { state: 'TX' } })));
    expect(html).toContain('License needed');
    expect((html.match(/role="radio"/g) ?? []).length).toBe(4);
    expect(html).toContain('no automated check yet');
  });
  it('review queue lists open items with approve/reject', () => {
    const html = renderToStaticMarkup(React.createElement(ThemeProvider as any, { initialPreference: 'light' },
      React.createElement(LicenseReviewQueueScreen, { items: [{ id: 'q1', state: 'TX', license_type: 'broker', license_number: 'FX-777', failed_checks: [], created_at: '2026-11-30', lookup_url: 'https://www.trec.texas.gov/' }], onDecide: async () => {} })));
    expect(html).toContain('License review (1 open)');
    expect(html).toContain('Approve');
  });
});
