import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import fs from 'node:fs';
import path from 'node:path';

const m = vi.hoisted(() => ({
  status: null as any,
  loading: false,
  secondsLeft: 0,
  rpc: vi.fn(),
  refresh: vi.fn(),
  focus: null as null | (() => void),
  activate: vi.fn(),
}));

vi.mock('../lib/supabase', () => ({ supabase: { rpc: m.rpc } }));
vi.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: () => {} }),
  useFocusEffect: (cb: () => void) => { m.focus = cb; },
  useRoute: () => ({ params: {} }),
}));
vi.mock('@expo/vector-icons', () => import('./mocks/vectorIcons'));
vi.mock('../hooks/useProfileBoost', () => ({
  useProfileBoostStatus: () => ({ status: m.status, loading: m.loading, secondsLeft: m.secondsLeft, refresh: m.refresh, activate: m.activate }),
}));

import { Batch1ProfileBoostCard } from '../components/profile/Batch1ProfileBoostCard';
import { getMyProfileBoostStatus, serverSecondsRemaining } from '../services/profileBoostGrantsService';

async function load(data: any, error: any = null) {
  m.rpc.mockImplementation(async (name: string) => {
    if (name !== 'get_my_profile_boost_status') throw new Error('Unexpected RPC ' + name);
    return { data, error };
  });
  m.status = await getMyProfileBoostStatus();
  m.secondsLeft = serverSecondsRemaining(m.status);
}
const base = {
  eligible: true, is_boosted: false, weekly_available: true, banked_earned: 0,
  profile_complete: false, expires_at: null, seconds_remaining: 0,
};
function render() {
  return renderToStaticMarkup(<Batch1ProfileBoostCard onOpenBoost={() => {}} onInvite={() => {}} onFinishProfile={() => {}} />);
}

describe('Batch 1 live renter boost card', () => {
  beforeEach(() => {
    m.status = null; m.loading = false; m.secondsLeft = 0; m.focus = null;
    m.rpc.mockReset(); m.refresh.mockReset(); m.refresh.mockResolvedValue(undefined);
  });

  it('offers the Batch 1 free boost only when the server says the weekly boost is available', async () => {
    await load(base);
    expect(m.rpc).toHaveBeenCalledWith('get_my_profile_boost_status');
    const html = render();
    expect(html).toContain('1 free weekly boost ready. Put your profile in front of more NYC roommates for 24 hours.');
    expect(html).toContain('Activate free boost');
  });

  it('shows the active boost, countdown, progress and stats action', async () => {
    await load({ ...base, is_boosted: true, weekly_available: false, seconds_remaining: 67335,
      expires_at: new Date(Date.now() + 67335 * 1000).toISOString() });
    const html = render();
    expect(html).toContain('Boost active');
    expect(html).toMatch(/18:42:\d\d left · ends /);
    expect(html).toContain('profile-boost-progress');
    expect(html).toContain('See boost stats');
    expect(html).not.toContain('Activate free boost');
  });

  it.each([
    ['saved earned boosts', { banked_earned: 2 }, '2 earned boosts ready · next free boost Monday'],
    ['one saved earned boost', { banked_earned: 1 }, '1 earned boost ready · next free boost Monday'],
    ['used free boost', {}, 'Next free boost Monday'],
    ['no boosts left', { profile_complete: true }, 'No boosts left · next free boost Monday'],
  ])('shows %s after the free boost is used', async (_name, extra, expected) => {
    await load({ ...base, weekly_available: false, ...extra });
    const html = render();
    expect(html).toContain(expected);
    expect(html).not.toContain('Activate free boost');
    expect(html).not.toContain('1 free weekly boost ready');
  });

  it('does not claim a free boost while loading, unavailable, or ineligible', async () => {
    m.loading = true;
    let html = render();
    expect(html).toContain('Loading');
    expect(html).not.toContain('Activate free boost');
    m.loading = false;
    await load(null, { message: 'Could not find the function', code: 'PGRST202' });
    expect(render()).toBe('');
    await load({ ...base, eligible: false });
    expect(render()).toBe('');
  });

  it('shows the finish-profile action only when ineligibility is due to an incomplete profile', async () => {
    await load({ ...base, eligible: false, ineligible_reason: 'profile_incomplete' });
    let html = render();
    expect(html).toContain('Finish your profile to use your free boost.');
    expect(html).toContain('profile-boost-finish');
    expect(html).toContain('>Finish your profile<');
    expect(html).not.toContain('Activate free boost');

    for (const reason of ['not_renter', 'restricted', null]) {
      await load({ ...base, eligible: false, profile_complete: false, ineligible_reason: reason });
      expect(render()).toBe('');
    }
  });

  it.each([
    [{ available: false }],
    [{ enabled: false }],
    [{ feature_enabled: false }],
  ])('hides the card when the server reports the feature is unavailable: %o', async (extra) => {
    await load({ ...base, ...extra });
    expect(render()).toBe('');
  });

  it('hides the card when the status request throws', async () => {
    m.rpc.mockRejectedValue(new Error('network'));
    m.status = await getMyProfileBoostStatus();
    expect(render()).toBe('');
  });

  it('shows the How boosts work link directly below Activate free boost', async () => {
    await load(base);
    const html = render();
    const activate = html.indexOf('profile-activate-boost');
    const how = html.indexOf('How boosts work');
    const invite = html.indexOf('Invite a friend for an extra boost');
    expect(activate).toBeGreaterThan(-1);
    expect(how).toBeGreaterThan(activate);
    expect(invite).toBeGreaterThan(how);
    const card = fs.readFileSync(path.resolve(__dirname, '../components/profile/Batch1ProfileBoostCard.tsx'), 'utf8');
    expect(card).toMatch(/label="Activate free boost"\s+variant=\{profileComplete \? 'primary' : 'outline'\}\s+onPress=\{\(\) => setConfirm\(true\)\}/);
    expect(card).toContain('<BoostConfirmSheet visible={confirm}');
    expect(card).toMatch(/onPress=\{onOpenBoost\}\s+accessibilityRole="link"\s+style=\{s.boostInviteBtn\}\s+testID="profile-boost-how"/);
  });

  it('shows the updated server state after the free boost has been used', async () => {
    await load(base);
    expect(render()).toContain('Activate free boost');
    await load({ ...base, weekly_available: false });
    const html = render();
    expect(html).toContain('Next free boost Monday');
    expect(html).not.toContain('Activate free boost');
  });

  it('uses the shared live card only in the renter profile block', () => {
    const view = fs.readFileSync(path.resolve(__dirname, '../components/profile/D3ProfileAndSettingsView.tsx'), 'utf8');
    expect(view).toContain('<Batch1ProfileBoostCard');
    expect(view).not.toContain('1 free weekly boost ready');
    const card = fs.readFileSync(path.resolve(__dirname, '../components/profile/Batch1ProfileBoostCard.tsx'), 'utf8');
    expect(card).toContain('useProfileBoostStatus()');
    expect(card).toContain('useFocusEffect(');
    expect(card).toContain('void refresh()');
  });
});
