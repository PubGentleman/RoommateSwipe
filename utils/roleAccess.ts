/**
 * Role access: ONE place that answers "which app role is this user in right now" and "what may that role see".
 *
 * Roles: renter, host (individual landlord), agent, company. Agent and Company stay hidden in the beta
 * (AGENT_COMPANY_ENABLED = false): their screens and tabs still exist but nobody can pick those roles at sign-up,
 * and the route guard keeps every other role out of them.
 *
 * Pure functions only (no React, no navigation), so they are unit tested in tests/roleAccess.test.ts.
 * The server enforces the same split (RLS / functions): see fixes/13_role_authorization.sql. UI hiding alone is not security.
 */
import { noLicenseFlagValue } from '../constants/noLicenseFlags';

export type AppRole = 'renter' | 'host' | 'agent' | 'company';

export interface RoleUser {
  role?: string | null;
  hostType?: string | null;
  activeMode?: string | null;
}

/** Agent/Landlord and Company roles are hidden in the beta. Flip with EXPO_PUBLIC_AGENT_COMPANY_ENABLED=true (default off). */
export const AGENT_COMPANY_ENABLED: boolean = noLicenseFlagValue(process.env.EXPO_PUBLIC_AGENT_COMPANY_ENABLED, false);

/** Sign-up / host-type pickers: false for 'agent' and 'company' while they are hidden. */
export function isHostTypeSelectable(type: string): boolean {
  return AGENT_COMPANY_ENABLED || (type !== 'agent' && type !== 'company');
}

/**
 * The role whose app the user sees right now. Agent and company accounts are host-only. An individual host may flip to
 * renter mode (activeMode); a renter account with activeMode 'host' (first-time host) is treated as host.
 */
export function resolveAppRole(user: RoleUser | null | undefined): AppRole {
  if (!user) return 'renter';
  if (user.hostType === 'company' || user.role === 'company') return 'company';
  if (user.hostType === 'agent' || user.role === 'agent') return 'agent';
  if (user.role === 'host') return user.activeMode === 'renter' ? 'renter' : 'host';
  return user.activeMode === 'host' ? 'host' : 'renter';
}

/** Host, agent and company all use the host-side (landlord) app. */
export const isHostSide = (role: AppRole): boolean => role !== 'renter';

/** Exact tab order per role (React Navigation route names). Agent and company have their own tab sets in HostTabNavigator. */
export const RENTER_TABS = ['Explore', 'Roommates', 'Groups', 'Messages', 'Profile'] as const;
export const HOST_TABS = ['Listings', 'Applications', 'Messages', 'Profile'] as const;

/** Labels shown in the tab bars and sidebars (route name -> label). */
export const RENTER_TAB_LABELS: Record<string, string> = {
  Explore: 'Explore', Roommates: 'Roommates', Groups: 'Groups', Messages: 'Messages', Profile: 'Profile',
};
export const HOST_TAB_LABELS: Record<string, string> = {
  Listings: 'My Listings', Applications: 'Applications', Messages: 'Messages', Profile: 'Profile',
};

/** Same menus for the web sidebar (route keys of the web stack). */
export const RENTER_WEB_NAV = [
  { key: 'WebExplore', label: 'Explore' },
  { key: 'WebRoommates', label: 'Roommates' },
  { key: 'WebGroups', label: 'Groups' },
  { key: 'WebMessages', label: 'Messages' },
  { key: 'WebProfile', label: 'Profile' },
] as const;
export const HOST_WEB_NAV = [
  { key: 'WebMyListings', label: 'My Listings' },
  { key: 'WebApplications', label: 'Applications' },
  { key: 'WebMessages', label: 'Messages' },
  { key: 'WebProfile', label: 'Profile' },
] as const;

/** Where each role lands after sign-in or when a guard turns it away. */
export const ROLE_HOME_WEB: Record<AppRole, string> = {
  renter: 'WebExplore', host: 'WebMyListings', agent: 'WebAgentGroups', company: 'WebCompanyDashboard',
};

/** Keeps only the tabs a role may show, in the role's order. Unknown tabs (hidden-but-registered ones) are dropped. */
export function visibleTabs<T extends { name: string }>(routes: readonly T[], order: readonly string[]): T[] {
  return order.map((n) => routes.find((r) => r.name === n)).filter((r): r is T => !!r);
}

/* ---- Web route guard tables ----------------------------------------------------------------------------------- */
const HOST_SIDE: AppRole[] = ['host', 'agent', 'company'];

const names = (list: string): string[] => list.split(/\s+/).filter(Boolean);

/** Landlord tools. Renters are turned away. */
const HOST_SIDE_ROUTES = names(`
  WebHostDashboard WebHostAnalytics WebHostInquiries WebHostListingDetail WebHostReviews WebMyListings WebApplications
  WebCreateListing WebBoostManagement WebBoostPacks WebListingBoost WebListingPerformance WebComparativeInsights
  WebInquiryTrends WebRevenueOverview WebInterestedUsers WebHostBrowseRenters WebGroupMatches WebGroupOutreach
  WebBrowseRenterGroups WebPiGroups WebPiGroupDetail
`);

/** Roommate / group search tools. Hosts, agents and companies are turned away. */
const RENTER_ROUTES = names(`
  WebRoommates WebGroups WebMyGroup WebNewGroup WebGroupSetup WebRoommateDetail WebRoommateOnboarding
  WebPlaceSeekerOnboarding WebApartmentPreferences WebSavedListings WebSavedSearches WebWhoLikedMe WebMatchesList
  WebMyInterests WebOpenGroups WebRequestJoinGroup WebJoinRequests WebGroupInvite WebInviteRoommates WebApartmentGroup
  WebGroupApartmentSuggestions WebMatchPriorities
`);

/** Agent-only and company-only screens (onboarding screens stay open: the account is not typed yet). */
const AGENT_ROUTES = names(`
  WebAgentGroups WebAgentBuildGroup WebAgentShortlists WebAgentBrowseRenters WebAgentChat WebAgentAIPairing WebAgentTopAgent
  WebAgentDashboard WebAgentSettings WebAgentGroupDetail WebAgentRevenue
`);
const COMPANY_ROUTES = names(`
  WebCompanyDashboard WebCompanyPipeline WebCompanyListings WebCompanyListingsLegacy WebCompanyTeam WebAssignListings
  WebCompanyAnalytics WebCompanyMessages WebCompanySettings WebCompanyBrowseRenters WebCompanyGroups WebCompanyRevenue
  WebCompanyAIPair WebCompanyProfile
`);

const ROUTE_ROLES: Record<string, AppRole[]> = {};
for (const n of HOST_SIDE_ROUTES) ROUTE_ROLES[n] = HOST_SIDE;
for (const n of RENTER_ROUTES) ROUTE_ROLES[n] = ['renter'];
for (const n of AGENT_ROUTES) ROUTE_ROLES[n] = ['agent'];
for (const n of COMPANY_ROUTES) ROUTE_ROLES[n] = ['company'];

/** Roles allowed on a web route, or null when the route is open to every signed-in role. */
export function routeRoles(routeName: string): AppRole[] | null {
  return ROUTE_ROLES[routeName] ?? null;
}

/** True when the role may open the route. Routes that are not in a table are open to every signed-in role. */
export function canAccessRoute(role: AppRole, routeName: string): boolean {
  const allowed = routeRoles(routeName);
  return allowed === null || allowed.includes(role);
}
