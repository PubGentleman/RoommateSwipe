import { describe, it, expect, vi, beforeEach } from 'vitest';

const rpc = vi.fn();
vi.mock('../lib/supabase', () => ({ supabase: { rpc: (...a: any[]) => rpc(...a) } }));
vi.mock('react-native', () => ({ Platform: { OS: 'web' } }));
vi.mock('@react-native-async-storage/async-storage', () => ({ default: { setItem: vi.fn(), getItem: vi.fn(), removeItem: vi.fn() } }));

import { normalizeOfferCode, offerCodeFromUrl, offerPath, offerUrl, savePendingOfferCode, readPendingOfferCode, clearPendingOfferCode } from '../utils/offerLink';
import { resolveRedirectTarget } from '../utils/pendingRedirect';
import { parseNativeDeepLink, normalizeNativeDeepLinkPath, getNativeDeepLinkNavigationArgs } from '../utils/nativeDeepLink';
import { isSignedOutPublicRoute } from '../navigation/signedOutRoutes';
import * as svc from '../services/offerLinkService';

const TOKEN = 'aB3dE5fG7hJ9kL1mN3pQ5r';

beforeEach(() => { rpc.mockReset(); clearPendingOfferCode(); });

describe('offer code helpers', () => {
  it('accepts tokens case-sensitively and aliases', () => {
    expect(normalizeOfferCode(TOKEN)).toBe(TOKEN);
    expect(normalizeOfferCode(' Bronx-Spring ')).toBe('Bronx-Spring');
    expect(normalizeOfferCode('a b')).toBeNull();
    expect(normalizeOfferCode('ab')).toBeNull();
    expect(normalizeOfferCode(null)).toBeNull();
  });
  it('reads codes from web and native URLs', () => {
    expect(offerCodeFromUrl(`/offer/${TOKEN}`)).toBe(TOKEN);
    expect(offerCodeFromUrl('https://rhomeapp.io/offer/Bronx-Spring?utm_source=ig')).toBe('Bronx-Spring');
    expect(offerCodeFromUrl(`rhome://offer/${TOKEN}`)).toBe(TOKEN);
    expect(offerCodeFromUrl('/offer/Bronx-Spring/')).toBe('Bronx-Spring');
    expect(offerCodeFromUrl('/invite/RHOME-ABC123')).toBeNull();
    expect(offerCodeFromUrl('/join/ABC')).toBeNull();
    expect(offerCodeFromUrl('https://evil.example/offer/Bronx-Spring')).toBeNull();
  });
  it('builds paths and urls', () => {
    expect(offerPath('Bronx-Spring')).toBe('/offer/Bronx-Spring');
    expect(offerUrl(TOKEN)).toBe(`https://rhomeapp.io/offer/${TOKEN}`);
  });
  it('keeps a pending code in memory', () => {
    expect(savePendingOfferCode(TOKEN)).toBe(TOKEN);
    expect(readPendingOfferCode()).toBe(TOKEN);
    expect(savePendingOfferCode('bad code')).toBeNull();
    clearPendingOfferCode();
    expect(readPendingOfferCode()).toBeNull();
  });
});

describe('redirect preservation', () => {
  it('resumes /offer/:code on the offer screen after sign-in', () => {
    expect(resolveRedirectTarget(`/offer/${TOKEN}`)).toEqual({ screen: 'WebOfferLink', params: { code: TOKEN } });
    expect(resolveRedirectTarget('/offer/Bronx-Spring')).toEqual({ screen: 'WebOfferLink', params: { code: 'Bronx-Spring' } });
  });
  it('does not change referral or group redirects', () => {
    expect(resolveRedirectTarget('/invite/RHOME-ABC123')?.screen).toBe('WebReferralInvite');
    expect(resolveRedirectTarget('/join/ABC123')?.screen).toBe('WebAcceptGroupInvite');
  });
  it('offer page is public signed out', () => {
    expect(isSignedOutPublicRoute('WebOfferLink')).toBe(true);
  });
});

describe('native deep links', () => {
  it('parses rhome://offer/:code and https offer links', () => {
    expect(parseNativeDeepLink(`rhome://offer/${TOKEN}`)).toEqual({ kind: 'offer_link', code: TOKEN });
    expect(parseNativeDeepLink('https://rhomeapp.io/offer/Bronx-Spring')).toEqual({ kind: 'offer_link', code: 'Bronx-Spring' });
    expect(normalizeNativeDeepLinkPath('rhome://offer/Bronx-Spring')).toBe('/offer/Bronx-Spring');
    expect(getNativeDeepLinkNavigationArgs({ kind: 'offer_link', code: TOKEN })).toEqual(['WebOfferLink', { code: TOKEN }]);
  });
  it('leaves existing native links alone', () => {
    expect(parseNativeDeepLink('rhome://join/ABC123')).toEqual({ kind: 'group_invite', code: 'ABC123' });
  });
});

describe('offerLinkService', () => {
  it('preview calls the anon-safe RPC with the normalized code', async () => {
    rpc.mockResolvedValue({ data: { state: 'valid', plan: 'plus' }, error: null });
    expect(await svc.getOfferLinkPreview(' Bronx-Spring ')).toEqual({ state: 'valid', plan: 'plus' });
    expect(rpc).toHaveBeenCalledWith('get_offer_link_preview', { p_code: 'Bronx-Spring' });
  });
  it('preview of a malformed code is not_found without a call', async () => {
    expect(await svc.getOfferLinkPreview('<x>')).toEqual({ state: 'not_found' });
    expect(rpc).not.toHaveBeenCalled();
  });
  it('redeem sends only the code', async () => {
    rpc.mockResolvedValue({ data: { status: 'granted', plan: 'elite' }, error: null });
    expect((await svc.redeemOfferLink(TOKEN)).status).toBe('granted');
    expect(rpc).toHaveBeenCalledWith('redeem_offer_link', { p_code: TOKEN });
  });
  it('redeem maps failures to error and bad codes to invalid_code', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'boom' } });
    expect((await svc.redeemOfferLink(TOKEN)).status).toBe('error');
    expect((await svc.redeemOfferLink('!')).status).toBe('invalid_code');
  });
  it('tracking never throws', async () => {
    rpc.mockRejectedValue(new Error('down'));
    await expect(svc.trackOfferLinkEvent(TOKEN, 'click', 'v1', 'web')).resolves.toBeUndefined();
  });
  it('admin create passes null max uses for unlimited', async () => {
    rpc.mockResolvedValue({ data: { status: 'created' }, error: null });
    await svc.adminCreateOfferLink({ plan: 'pro', durationValue: 2, durationUnit: 'week', maxUses: null, alias: 'HOSTS' });
    expect(rpc).toHaveBeenCalledWith('admin_create_offer_link', expect.objectContaining({ p_plan: 'pro', p_max_uses: null, p_duration_unit: 'week', p_alias: 'HOSTS' }));
  });
});
