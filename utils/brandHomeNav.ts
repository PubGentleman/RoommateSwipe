import { navigationRef } from '../navigation/navigationRef';
import { brandHomeTarget } from './brandHome';

export function rootRouteNames(): string[] | null {
  try {
    if (!navigationRef.isReady()) return null;
    return (navigationRef.getRootState()?.routeNames as string[] | undefined) ?? null;
  } catch { return null; }
}

/** Click handler shared by the web header logos. Does nothing when the current navigator has no home route (setup gates). */
export function goBrandHome(auth: { user?: any; activeMode?: 'renter' | 'host' | null } | null | undefined): boolean {
  const target = brandHomeTarget({ signedIn: !!auth?.user, user: auth?.user, activeMode: auth?.activeMode ?? null, routeNames: rootRouteNames() });
  if (!target) return false;
  try { (navigationRef as any).navigate(target); return true; } catch { return false; }
}
