import { Platform } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import * as Linking from 'expo-linking';
import { navigationRef } from '../../navigation/navigationRef';
import { rhomeLinkPath } from '../../services/announcementService';

/** Web path -> in-app screen. Unknown rhomeapp.io paths open in an in-app browser, so the button is never dead. */
const NATIVE_ROUTES: [RegExp, string][] = [
  [/^\/(places|discover|explore)?\/?$/, 'WebDiscover'],
  [/^\/roommates\/?$/, 'WebRoommates'],
  [/^\/groups\/?$/, 'WebGroups'],
  [/^\/messages\/?$/, 'WebMessages'],
  [/^\/profile\/?$/, 'WebProfile'],
  [/^\/settings\/?$/, 'WebSettings'],
  [/^\/settings\/notifications\/?$/, 'WebNotificationPreferences'],
  [/^\/notifications\/?$/, 'WebNotifications'],
  [/^\/events\/?$/, 'WebEvents'],
  [/^\/plans\/?$/, 'WebPlans'],
  [/^\/invite-friends\/?$/, 'WebInviteFriends'],
  [/^\/host\/dashboard\/?$/, 'WebHostDashboard'],
  [/^\/host\/listings\/?$/, 'WebMyListings'],
  [/^\/saved\/listings\/?$/, 'WebSavedListings'],
];

export function nativeScreenForPath(path: string): string | null {
  const clean = path.split(/[?#]/)[0] || '/';
  for (const [re, screen] of NATIVE_ROUTES) if (re.test(clean)) return screen;
  return null;
}

export function openAnnouncementLink(url: string | null) {
  const path = rhomeLinkPath(url);
  if (!path) return;
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined') window.location.assign(path);
    return;
  }
  const screen = nativeScreenForPath(path);
  if (screen) {
    try {
      if (navigationRef.isReady()) { navigationRef.navigate(screen as never); return; }
    } catch { /* fall through to the in-app browser */ }
  }
  const abs = 'https://rhomeapp.io' + (path.startsWith('/') ? path : '/' + path);
  WebBrowser.openBrowserAsync(abs).catch(() => { Linking.openURL(abs).catch(() => {}); });
}

