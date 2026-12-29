import { CommonActions } from '@react-navigation/routers';
import { navigationRef } from '../navigation/navigationRef';

/**
 * Native renter chrome (Dec 29 2026): the top-right Pi button and the account drawer's rows are rendered by
 * NativeRenterShellProvider, which sits ABOVE the renter Tab.Navigator (it wraps it) inside the root stack's "Main"
 * screen. useNavigation() there is the root stack, which has no "Pi" route, so navigate('Pi') did nothing.
 * "Pi" is a tab of the renter tab navigator mounted by the root "Main" screen, so reach it through Main.
 */
export const NATIVE_PI_TARGET = { name: 'Main', params: { screen: 'Pi' } } as const;

type NavLike = {
  isReady?: () => boolean;
  dispatch: (action: any) => void;
  getRootState?: () => { routeNames?: string[] } | undefined;
};

function rootHasMain(ref: NavLike): boolean {
  const names = ref.getRootState?.()?.routeNames;
  return !Array.isArray(names) || names.includes('Main');
}

/** Opens the Pi tab from the native renter shell. Returns true when the navigation action was dispatched. */
export function openNativePi(ref: NavLike = navigationRef as unknown as NavLike): boolean {
  try {
    if (ref.isReady && !ref.isReady()) return false;
    if (!rootHasMain(ref)) return false;
    ref.dispatch(CommonActions.navigate('Main', { screen: 'Pi' }));
    return true;
  } catch {
    return false;
  }
}

/** Opens a renter tab (optionally a nested screen) from the native renter shell, through the root "Main" screen. */
export function openNativeRenterTab(screen: string, nested?: string, ref: NavLike = navigationRef as unknown as NavLike): boolean {
  try {
    if (ref.isReady && !ref.isReady()) return false;
    if (!rootHasMain(ref)) return false;
    ref.dispatch(CommonActions.navigate('Main', nested ? { screen, params: { screen: nested } } : { screen }));
    return true;
  } catch {
    return false;
  }
}

/** Opens the native Help / FAQ screen, which is registered on the root stack. */
export function openNativeHelpFaq(ref: NavLike = navigationRef as unknown as NavLike): boolean {
  try {
    if (ref.isReady && !ref.isReady()) return false;
    ref.dispatch(CommonActions.navigate('HelpFaq'));
    return true;
  } catch {
    return false;
  }
}
