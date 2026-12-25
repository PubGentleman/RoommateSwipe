import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import fs from 'node:fs';
import path from 'node:path';

vi.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: () => {} }) }));
vi.mock('@expo/vector-icons', () => import('./mocks/vectorIcons'));

import {
  STATE_LISTING_TERMS,
  getStateListingTerms,
  hasAcceptedStateTerms,
  normalizeStateCode,
  type StateListingTerms,
} from '../constants/stateTerms';
import {
  stateTermsNeededForSave,
  acceptStateListingTerms,
  fetchMyStateTermsAcceptances,
  isStateTermsNotAppliedError,
  isStateTermsRequiredError,
  listingWasPublished,
  __resetStateTermsCache,
} from '../services/stateTermsService';
import { StateTermsModalBody, agreeAndPublishStateTerms } from '../components/StateTermsModal';

const read = (p: string) => fs.readFileSync(path.resolve(__dirname, '..', p), 'utf8');

function fakeClient(opts: { rows?: any[]; selectError?: any; rpcError?: any; rpcData?: any } = {}) {
  const calls: any[] = [];
  return {
    calls,
    from: (table: string) => ({
      select: (cols: string) => {
        calls.push({ table, cols });
        return Promise.resolve(opts.selectError ? { data: null, error: opts.selectError } : { data: opts.rows ?? [], error: null });
      },
    }),
    rpc: (fn: string, args: any) => {
      calls.push({ rpc: fn, args });
      return Promise.resolve(opts.rpcError ? { data: null, error: opts.rpcError } : { data: opts.rpcData ?? '2026-12-25T00:00:00Z', error: null });
    },
  };
}

beforeEach(() => __resetStateTermsCache());

describe('state normalization', () => {
  it('maps NY, ny and New York to NY', () => {
    expect(normalizeStateCode('NY')).toBe('NY');
    expect(normalizeStateCode('ny')).toBe('NY');
    expect(normalizeStateCode('New York')).toBe('NY');
    expect(normalizeStateCode('  new   york ')).toBe('NY');
    expect(getStateListingTerms('NY')?.stateCode).toBe('NY');
    expect(getStateListingTerms('ny')?.version).toBe('2026-12-24');
    expect(getStateListingTerms('New York')?.stateName).toBe('New York');
  });
  it('returns null for unconfigured states and unknown values', () => {
    expect(getStateListingTerms('NJ')).toBeNull();
    expect(getStateListingTerms('New Jersey')).toBeNull();
    expect(getStateListingTerms('TBD')).toBeNull();
    expect(getStateListingTerms('')).toBeNull();
    expect(getStateListingTerms(null)).toBeNull();
  });
});

describe('acceptance matching', () => {
  it('accepts only the current version (older version re-prompts)', () => {
    expect(hasAcceptedStateTerms([{ state_code: 'NY', terms_version: '2026-12-24' }], 'New York')).toBe(true);
    expect(hasAcceptedStateTerms([{ state_code: 'NY', terms_version: '2026-01-01' }], 'NY')).toBe(false);
    expect(hasAcceptedStateTerms([], 'ny')).toBe(false);
  });
  it('a state with no configured terms never requires acceptance', () => {
    expect(hasAcceptedStateTerms([], 'NJ')).toBe(true);
  });
  it('adding a mock NJ entry automatically requires NJ terms', () => {
    const nj: StateListingTerms = { ...STATE_LISTING_TERMS.NY, stateCode: 'NJ', stateName: 'New Jersey', version: '2027-01-01' };
    const registry = { ...STATE_LISTING_TERMS, NJ: nj };
    expect(getStateListingTerms('New Jersey', registry)?.stateCode).toBe('NJ');
    expect(hasAcceptedStateTerms([], 'nj', registry)).toBe(false);
    expect(hasAcceptedStateTerms([{ state_code: 'NJ', terms_version: '2027-01-01' }], 'New Jersey', registry)).toBe(true);
  });
});

describe('stateTermsNeededForSave', () => {
  it('requires the pop-up when publishing a NY listing with no acceptance', async () => {
    const c = fakeClient({ rows: [] });
    const t = await stateTermsNeededForSave({ listingState: 'New York', publishing: true }, c as any);
    expect(t?.stateCode).toBe('NY');
  });
  it('does not gate saving a draft', async () => {
    const c = fakeClient({ rows: [] });
    expect(await stateTermsNeededForSave({ listingState: 'NY', publishing: false }, c as any)).toBeNull();
  });
  it('does not re-prompt when editing an already published listing in the same state', async () => {
    const c = fakeClient({ rows: [] });
    expect(await stateTermsNeededForSave({ listingState: 'NY', publishing: true, wasPublished: true, previousState: 'New York' }, c as any)).toBeNull();
  });
  it('re-prompts when a published listing moves into a required state', async () => {
    const c = fakeClient({ rows: [] });
    const t = await stateTermsNeededForSave({ listingState: 'New York', publishing: true, wasPublished: true, previousState: 'NJ' }, c as any);
    expect(t?.stateCode).toBe('NY');
  });
  it('does not prompt once accepted at the current version, and prompts again after a version change', async () => {
    expect(await stateTermsNeededForSave({ listingState: 'ny', publishing: true }, fakeClient({ rows: [{ state_code: 'NY', terms_version: '2026-12-24' }] }) as any)).toBeNull();
    __resetStateTermsCache();
    const t = await stateTermsNeededForSave({ listingState: 'ny', publishing: true }, fakeClient({ rows: [{ state_code: 'NY', terms_version: '2025-01-01' }] }) as any);
    expect(t?.version).toBe('2026-12-24');
  });
  it('fails open while draft 197 is not applied', async () => {
    const c = fakeClient({ selectError: { code: 'PGRST205', message: "Could not find the table 'public.user_state_terms_acceptances' in the schema cache" } });
    expect(await fetchMyStateTermsAcceptances(c as any)).toBeUndefined();
    expect(await stateTermsNeededForSave({ listingState: 'NY', publishing: true }, c as any)).toBeNull();
    expect(isStateTermsNotAppliedError({ code: '42P01' })).toBe(true);
  });
  it('exempts admin and support, and ignores unconfigured states', async () => {
    expect(await stateTermsNeededForSave({ listingState: 'NY', publishing: true, role: 'admin' }, fakeClient() as any)).toBeNull();
    expect(await stateTermsNeededForSave({ listingState: 'NJ', publishing: true }, fakeClient() as any)).toBeNull();
  });
  it('records acceptance through the RPC with the normalized state code', async () => {
    const c = fakeClient();
    await acceptStateListingTerms(c as any, 'New York', '2026-12-24');
    expect(c.calls).toContainEqual({ rpc: 'record_state_terms_acceptance', args: { p_state_code: 'NY', p_version: '2026-12-24' } });
  });
  it('recognizes the server guard error', () => {
    expect(isStateTermsRequiredError({ code: 'P1970', message: 'state_terms_required' })).toBe(true);
    expect(isStateTermsRequiredError({ code: '23514', message: 'other' })).toBe(false);
  });
  it('listingWasPublished treats drafts, rented and archived as not published, paused as published', () => {
    expect(listingWasPublished({ isDraft: true })).toBe(false);
    expect(listingWasPublished({ isRented: true })).toBe(false);
    expect(listingWasPublished({ isArchived: true })).toBe(false);
    expect(listingWasPublished({ is_active: false })).toBe(false);
    expect(listingWasPublished({ isPaused: true, isDraft: false })).toBe(true);
    expect(listingWasPublished({ isDraft: false })).toBe(true);
  });
});

describe('StateTermsModal', () => {
  const html = () => renderToStaticMarkup(
    <StateTermsModalBody terms={STATE_LISTING_TERMS.NY} onCancel={() => {}} onAccepted={() => {}} />,
  ).replace(/&#x27;/g, "'");

  it('shows the state, title, bullets and terms link, starts unchecked, and disables Agree & Publish', () => {
    const out = html();
    expect(out).toContain('New York');
    expect(out).toContain('New York listing terms and disclosures');
    expect(out).toContain('not a real estate broker');
    expect(out).toContain('one month');
    expect(out).toContain('lawful source of income');
    expect(out).toContain('Read the full Terms of Service');
    expect(out).toContain('Agree &amp; Publish');
    const box = out.slice(out.indexOf('state-terms-checkbox') - 400, out.indexOf('state-terms-checkbox') + 200);
    expect(box).toContain('aria-checked="false"');
    const btnStart = out.lastIndexOf('<', out.indexOf('data-testid="state-terms-agree"') >= 0 ? out.indexOf('data-testid="state-terms-agree"') : out.indexOf('state-terms-agree'));
    const btn = out.slice(btnStart, out.indexOf('>', btnStart));
    expect(btn).toMatch(/disabled|aria-disabled="true"/);
  });

  it('renders nothing without terms', () => {
    expect(renderToStaticMarkup(<StateTermsModalBody terms={null} onCancel={() => {}} onAccepted={() => {}} />)).toBe('');
  });

  it('does not call the RPC or publish when the box is unchecked (cancel path never calls agree)', async () => {
    const accept = vi.fn();
    const publish = vi.fn();
    const res = await agreeAndPublishStateTerms({ terms: STATE_LISTING_TERMS.NY, agreed: false, accept, publish });
    expect(res.ok).toBe(false);
    expect(accept).not.toHaveBeenCalled();
    expect(publish).not.toHaveBeenCalled();
  });

  it('check + agree calls the RPC with the exact state and version, then publishes', async () => {
    const order: string[] = [];
    const accept = vi.fn(async () => { order.push('accept'); });
    const publish = vi.fn(async () => { order.push('publish'); });
    const res = await agreeAndPublishStateTerms({ terms: STATE_LISTING_TERMS.NY, agreed: true, accept, publish });
    expect(res.ok).toBe(true);
    expect(accept).toHaveBeenCalledWith('NY', '2026-12-24');
    expect(order).toEqual(['accept', 'publish']);
  });

  it('an RPC error does not publish', async () => {
    const accept = vi.fn(async () => { throw new Error('network down'); });
    const publish = vi.fn();
    const res = await agreeAndPublishStateTerms({ terms: STATE_LISTING_TERMS.NY, agreed: true, accept, publish });
    expect(res.ok).toBe(false);
    expect(res.error).toBe('network down');
    expect(publish).not.toHaveBeenCalled();
  });

  it('cancel only closes: the modal cancel button calls onCancel and the source never publishes from it', () => {
    const src = read('components/StateTermsModal.tsx');
    expect(src).toContain('testID="state-terms-cancel"');
    expect(src).toMatch(/onPress=\{onCancel\}[^>]*testID="state-terms-cancel"/);
    expect(src).toContain('useState(false)');
  });
});

describe('wiring', () => {
  it('gates web and mobile publish flows and the draft Publish action, and never uses geolocation', () => {
    for (const f of [
      'screens/web/WebCreateListingScreen.tsx',
      'screens/host/CreateEditListingScreen.tsx',
      'screens/web/WebMyListingsScreen.tsx',
      'screens/host/MyListingsScreen.tsx',
      'screens/host/HostListingDetailScreen.tsx',
      'screens/web/WebHostListingDetailScreen.tsx',
    ]) {
      const src = read(f);
      expect(src, f).toContain('useStateTermsGate');
      expect(src, f).toContain('{stateTermsModal}');
    }
    expect(read('screens/web/WebMyListingsScreen.tsx')).toMatch(/publishDraft[\s\S]{0,600}ensureStateTerms/);
    const all = ['constants/stateTerms.ts', 'services/stateTermsService.ts', 'components/StateTermsModal.tsx', 'hooks/useStateTermsGate.tsx'].map(read).join('\n');
    expect(all).not.toMatch(/geolocation|getCurrentPosition/);
  });
  it('draft 197 SQL follows the consent RPC pattern and is marked not applied', () => {
    const sql = read('supabase/drafts/state-terms-1225/197_user_state_terms_acceptances_APPLIED_IN_PROD.sql');
    expect(sql).toContain('NOT APPLIED');
    expect(sql).toContain('create or replace function public.record_state_terms_acceptance');
    expect(sql).toContain('security definer');
    expect(sql).toContain("set search_path = ''");
    expect(sql).toContain("('NY', '2026-12-24', true)");
    expect(read('supabase/drafts/state-terms-1225/197_user_state_terms_acceptances.rollback.sql')).toContain('drop table if exists public.user_state_terms_acceptances');
  });
});
