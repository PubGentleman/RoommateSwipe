import { ROLE_HOME_WEB, resolveAppRole, type AppRole } from './roleAccess';

/**
 * Where clicking the Rhome logo / name in a web header goes (Errol, Dec 7 2026):
 *   signed out -> the public landing page (WebHome, path "/")
 *   signed in  -> that role's main app home (ROLE_HOME_WEB: renter Explore, host My Listings, agent Groups, company Dashboard)
 * `routeNames` is the set of routes in the navigator that is mounted right now. The setup gates (birthday, "What are you looking for?",
 * first-profile wizard) mount their own small navigator without the app home; there the logo cannot jump ahead of a required step, so it
 * returns null and the click does nothing.
 */
export const PUBLIC_HOME_ROUTE = 'WebHome';

export function brandHomeTarget(input: { signedIn: boolean; user?: Parameters<typeof resolveAppRole>[0]; activeMode?: 'renter' | 'host' | null; routeNames?: readonly string[] | null }): string | null {
  let target: string;
  if (!input.signedIn) target = PUBLIC_HOME_ROUTE;
  else {
    const u: any = input.user || {};
    const role: AppRole = resolveAppRole({ ...u, activeMode: input.activeMode ?? u.activeMode });
    target = ROLE_HOME_WEB[role];
  }
  if (input.routeNames && !input.routeNames.includes(target)) return null;
  return target;
}

export const BRAND_HOME_LABEL = 'Rhome home';
