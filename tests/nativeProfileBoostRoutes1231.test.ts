import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const platform = vi.hoisted(() => ({ OS: 'ios' }));
vi.mock('react-native', () => ({ Platform: platform }));

import { BOOST_ROUTES, goTo } from '../components/boost/boostNav';

const read = (p: string) => fs.readFileSync(path.resolve(__dirname, '..', p), 'utf8');

describe('Native renter profile boost routes', () => {
  it('registers WebProfileBoost and BoostInviteCode in the signed-in native Profile stack', () => {
    const stack = read('navigation/ProfileStackNavigator.tsx');
    expect(stack).toMatch(/export type ProfileStackParamList = \{[\s\S]*WebProfileBoost: undefined;[\s\S]*BoostInviteCode: undefined;[\s\S]*\};/);
    expect(stack).toContain("import WebProfileBoostScreen from '../screens/web/WebProfileBoostScreen';");
    expect(stack).toContain("import BoostInviteCodeScreen from '../screens/shared/BoostInviteCodeScreen';");
    expect(stack).toMatch(/Platform\.OS !== 'web' && \([\s\S]*<Stack\.Screen name="WebProfileBoost" component=\{GuardedWebProfileBoostScreen\}/);
    expect(stack).toMatch(/Platform\.OS !== 'web' && \([\s\S]*<Stack\.Screen name="BoostInviteCode" component=\{GuardedBoostInviteCodeScreen\}/);
    expect(stack).toContain("roleScreen('WebProfileBoost', WebProfileBoostScreen)");
    expect(stack).toContain("roleScreen('BoostInviteCode', BoostInviteCodeScreen)");
    for (const nav of ['navigation/RenterTabNavigator.tsx', 'navigation/HostTabNavigator.tsx']) {
      expect(read(nav)).toContain('<ProfileStackNavigator />');
    }
  });

  it.each(['ios', 'android'])('opens the registered profile routes directly and from another stack on %s', (os) => {
    platform.OS = os;
    const inProfile = { getState: () => ({ routeNames: ['ProfileMain', 'InviteFriends', 'WebProfileBoost', 'BoostInviteCode'] }), navigate: vi.fn() };
    const outside = { getState: () => ({ routeNames: ['Dashboard'] }), navigate: vi.fn() };
    for (const route of [BOOST_ROUTES.boost, BOOST_ROUTES.inviteCode]) {
      goTo(inProfile, route);
      expect(inProfile.navigate).toHaveBeenLastCalledWith(route, undefined);
      goTo(outside, route);
      expect(outside.navigate).toHaveBeenLastCalledWith('Main', { screen: 'Profile', params: { screen: route } });
    }
    expect(read('components/boost/InviteFriendsBody.tsx')).toContain('goTo(navigation, BOOST_ROUTES.inviteCode)');
    expect(read('components/profile/D3ProfileAndSettingsView.tsx')).toContain("onNavigate('WebProfileBoost', 'WebProfileBoost')");
    expect(read('screens/shared/D3NativeProfileScreen.tsx')).toContain('navigation.navigate(target as any, params)');
  });
});
