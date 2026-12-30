import { isWholeApartmentRenter } from './wholeApartment';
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
import { navKeyEnabled, noLicenseFlagValue } from '../constants/noLicenseFlags';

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

/**
 * Mode a user starts in, from the account role and the value stored in profiles.active_mode.
 * profiles.active_mode is NOT NULL DEFAULT 'renter' (live column default), so a stored 'renter' on a HOST account is almost always just that
 * default (30 of the 36 hosts that have a profile row), not a choice, and a host who signed in on a new browser or device was shown the
 * renter app. A host therefore always starts in host mode; an explicit switch to renter mode is remembered per device
 * (`@rhome/active_mode:<id>`, applied after this by AuthContext). A renter account keeps its stored value ('host' = first-time host).
 */
export const initialActiveMode = (role?: string | null, stored?: string | null): 'renter' | 'host' =>
  role === 'host' ? 'host' : stored === 'host' ? 'host' : 'renter';

/** Host, agent and company all use the host-side (landlord) app. */
export const isHostSide = (role: AppRole): boolean => role !== 'renter';

/** Exact tab order per role (React Navigation route names). Agent and company have their own tab sets in HostTabNavigator. */
// Dec 27 2026 (Errol, CTO-168): bottom bar is Rooms (Discover) / Roommates / Groups / Messages. Pi moves to a top-bar
// button and Profile / Saved / Settings / Help / Sign out live in the drawer opened by the Rhome logo.
export const RENTER_TABS = ['Discover', 'Roommates', 'Groups', 'Messages'] as const;
// Dec 14 2026 (Errol approved): individual hosts see Dashboard first in the bottom bar; the app still opens on Listings.
// Dec 27 2026 (Errol approved): the redundant host Applications tab is replaced by Inquiries.
// Dec 29 2026 (Errol, D3 host tabs): 4-tab bar Dashboard / Roommates / Groups / Messages. Profile & Settings live in the logo drawer.
export const HOST_TABS = ['Dashboard', 'Roommates', 'Groups', 'Messages'] as const;

/** CTO-65/CTO-67 (Wave 1): whole-apartment renters hide Roommates & Groups; have_group renters hide Roommates (keep Groups). */
export function renterTabsFor(searchType: string | null | undefined, listingPref?: string | null): readonly string[] {
  // CTO-159: solo whole apartment (entire_apartment, or solo/partner set to whole units) hides Groups; have_group keeps it.
  // CTO-168: whole-apartment and pre-formed group seekers do not swipe roommates, so Roommates is hidden for them.
  let tabs: readonly string[] = RENTER_TABS;
  if (searchType === 'have_group' || isWholeApartmentRenter(searchType, listingPref)) tabs = tabs.filter((t) => t !== 'Roommates');
  if (isWholeApartmentRenter(searchType, listingPref)) tabs = tabs.filter((t) => t !== 'Groups');
  return tabs;
}

/** Labels shown in the tab bars and sidebars (route name -> label). */
export const RENTER_TAB_LABELS: Record<string, string> = {
  Discover: 'Places', Pi: 'Pi', Explore: 'Explore', Roommates: 'Roommates', Groups: 'Groups', Messages: 'Messages', Profile: 'Profile',
};
export const HOST_TAB_LABELS: Record<string, string> = {
  Dashboard: 'Dashboard', Roommates: 'Roommates', Groups: 'Groups', Messages: 'Messages', Listings: 'My Listings', Inquiries: 'Inquiries', Profile: 'Profile',
};

/** Same menus for the web sidebar (route keys of the web stack). */
export const RENTER_WEB_NAV = [
  { key: 'WebExplore', label: 'Places' },
  { key: 'WebRoommates', label: 'Roommates' },
  { key: 'WebGroups', label: 'Groups' },
  { key: 'WebMessages', label: 'Messages' },
] as const;
export const HOST_WEB_NAV = [
  { key: 'WebHostDashboard', label: 'Dashboard' },
  { key: 'WebHostBrowseRenters', label: 'Roommates' },
  { key: 'WebHostInviteGroups', label: 'Groups' },
  { key: 'WebMessages', label: 'Messages' },
] as const;

/* ---- Profile menu: everything that is not one of the tabs lives here ------------------------------------------------ */
export interface ProfileLink { key: string; label: string; icon: string }
export interface ProfileSection { title: string; links: ProfileLink[] }

const L = (key: string, label: string, icon: string): ProfileLink => ({ key, label, icon });

// Dec 25 2026 streamlining: trimmed to match the iOS Profile sections ("Your Profile" + "Settings & Support").
// Discover/Matching/Saved shortcuts that duplicate tabs or live elsewhere were removed from the menu.
const RENTER_PROFILE_SECTIONS: ProfileSection[] = [
  { title: 'Your Profile', links: [
    L('WebProfileQuestionnaire', 'Edit profile', 'edit-2'), L('WebMatchPriorities', 'Match priorities', 'sliders'),
    L('WebVerification', 'Verify identity', 'check-circle'),
  ] },
  { title: 'Settings & Support', links: [
    L('WebSettings', 'Settings', 'settings'), L('WebNotificationPreferences', 'Notifications', 'bell'),
    L('WebMyInterests', 'My interests', 'heart'), L('WebRenterReviews', 'My reviews', 'star'),
    L('WebLifestyleQuestions', 'Lifestyle questions', 'moon'), L('WebPrivacySecurity', 'Privacy & security', 'lock'),
    L('WebInviteFriends', 'Invite friends', 'gift'), L('WebTermsOfService', 'Terms of Service', 'file-text'),
    L('WebAboutInApp', 'About Rhome', 'info'),
  ] },
];

const HOST_PROFILE_SECTIONS: ProfileSection[] = [
  { title: 'Your Profile', links: [
    L('WebProfileQuestionnaire', 'Edit profile', 'edit-2'), L('WebMyListings', 'My Listings', 'home'),
    L('WebHostInquiries', 'Inquiries', 'inbox'),
    L('WebVerification', 'Verify identity', 'check-circle'),
  ] },
  { title: 'Settings & Support', links: [
    L('WebSettings', 'Settings', 'settings'), L('WebNotificationPreferences', 'Notifications', 'bell'),
    L('WebPrivacySecurity', 'Privacy & security', 'lock'), L('WebInviteFriends', 'Invite friends', 'gift'),
    // CTO-69: host parity on web - subscription / billing and license verification live in the host Profile menu.
    L('WebHostSubscription', 'Subscription & billing', 'credit-card'), L('WebBillingHistory', 'Billing history', 'file-text'),
    L('LicenseVerification', 'License verification', 'award'),
    L('WebTermsOfService', 'Terms of Service', 'file-text'), L('WebAboutInApp', 'About Rhome', 'info'),
  ] },
];

/** Profile menu for the role (renter or host). Agent/company use their own shells. Admins get an Admin section. */
export function profileMenuFor(role: AppRole, isAdmin = false): ProfileSection[] {
  if (role === 'agent' || role === 'company') return [];
  const base = role === 'host' ? HOST_PROFILE_SECTIONS : RENTER_PROFILE_SECTIONS;
  const sections = base
    .map((s) => ({ title: s.title, links: s.links.filter((l) => navKeyEnabled(l.key)) }))
    .filter((s) => s.links.length > 0);
  return isAdmin ? [...sections, { title: 'Admin', links: [L('WebAdmin', 'Admin dashboard', 'shield')] }] : sections;
}

/** Where each role lands after sign-in or when a guard turns it away. */
export const ROLE_HOME_WEB: Record<AppRole, string> = {
  renter: 'WebDiscover', host: 'WebHostDashboard', agent: 'WebAgentGroups', company: 'WebCompanyDashboard',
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
  WebBrowseRenterGroups WebPiGroups WebPiGroupDetail WebHostShowings WebHostInviteGroups WebHostGroupInvites WebTeamManagement
  WebRenterGroupDetail
`);

/** Roommate / group search tools. Hosts, agents and companies are turned away. */
const RENTER_ROUTES = names(`
  WebRoommates WebGroups WebMyGroup WebNewGroup WebGroupSetup WebRoommateDetail WebRoommateOnboarding
  WebPlaceSeekerOnboarding WebApartmentPreferences WebSavedListings WebSavedSearches WebWhoLikedMe WebMatchesList
  WebMyInterests WebOpenGroups WebRequestJoinGroup WebJoinRequests WebGroupInvite WebInviteRoommates WebApartmentGroup
  WebGroupApartmentSuggestions WebMatchPriorities WebProfileBoost WebGroupSwipe WebRoommateGroupDetail
`);

/** Agent-only and company-only screens. Pass 22: onboarding and company group invite are guarded too (hosts/renters saw the forms). */
const AGENT_ROUTES = names(`
  WebAgentOnboarding
  WebAgentGroups WebAgentBuildGroup WebAgentShortlists WebAgentBrowseRenters WebAgentChat WebAgentAIPairing WebAgentTopAgent
  WebAgentDashboard WebAgentSettings WebAgentGroupDetail WebAgentRevenue
`);
const COMPANY_ROUTES = names(`
  WebCompanyOnboarding WebCompanyGroupInvite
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
