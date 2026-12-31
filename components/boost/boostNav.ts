/** CTO-66: route names for boost surfaces. Web uses the Web* screens; native uses the Profile stack. */
import { Platform } from 'react-native';

const web = Platform.OS === 'web';
export const BOOST_ROUTES = {
  boost: 'WebProfileBoost', // /profile/boost on web; registered in the native Profile stack too
  invite: web ? 'WebInviteFriends' : 'InviteFriends',
  profileEdit: web ? 'WebProfileQuestionnaire' : 'ProfileQuestionnaire',
  verification: web ? 'WebVerification' : 'Verification',
  inviteCode: 'BoostInviteCode', // /profile/invite-code
  profile: web ? 'WebProfile' : 'ProfileMain',
} as const;

export function goTo(navigation: any, route: string, params?: any) {
  try {
    if ((route === 'WebProfileBoost' || route === 'BoostInviteCode') && Platform.OS !== 'web') {
      const names: string[] | undefined = navigation.getState?.()?.routeNames;
      if (names && !names.includes(route)) {
        navigation.navigate('Main', { screen: 'Profile', params: params === undefined ? { screen: route } : { screen: route, params } });
        return;
      }
    }
    navigation.navigate(route as never, params as never);
  } catch { /* no-op */ }
}
