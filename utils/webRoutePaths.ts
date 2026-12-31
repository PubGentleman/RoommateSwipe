/**
 * Web URL paths -> React Navigation screen names, mirroring the linking config in App.tsx.
 * Used to resume a saved in-app path after sign-in (utils/pendingRedirect.resolveRedirectTarget).
 * Keep in sync with App.tsx linking (tests/qa17Fixes1224.test.ts checks every entry exists in App.tsx).
 */
import { UNLINKED_WEB_SCREEN_PATHS } from '../navigation/unlinkedWebScreenPaths';

const LINKED: Record<string, string> = {
  WebHowItWorks: 'how-it-works',
  WebPricing: 'pricing',
  WebAbout: 'about',
  WebDownload: 'download',
  WebFAQ: 'faq',
  WebPrivacyPolicy: 'privacy',
  WebTermsOfService: 'terms',
  WebContact: 'contact',
  WebCityAreas: 'boroughs',
  WebCityArea: 'boroughs/:slug',
  WebDiscover: 'discover',
  WebExplore: 'explore',
  WebRoommates: 'roommates',
  WebGroups: 'groups',
  WebMessages: 'messages',
  WebProfile: 'profile',
  WebSettings: 'settings',
  WebVerification: 'verification',
  WebAIAssistant: 'ai-assistant',
  WebEvents: 'events',
  WebEventDetail: 'events/:id',
  WebCreateEvent: 'events/new',
  WebTestimonials: 'profile/testimonials',
  WebMyInterests: 'profile/interests',
  WebLifestyleQuestions: 'profile/lifestyle',
  WebAffiliateApply: 'affiliate/apply',
  WebAffiliateDashboard: 'affiliate',
  WebRenterReviews: 'profile/my-reviews',
  WebHostReviews: 'host/reviews',
  WebPiGroups: 'host/pi-groups',
  WebPiGroupDetail: 'host/pi-groups/:id',
  WebPiInvite: 'pi-invite/:id',
  WebPiReplacementVote: 'pi-vote/:id',
  WebAiGroupInvite: 'ai-invite/:id',
  WebPiAutoMatchSettings: 'pi-auto-match',
  WebHostListingDetail: 'listing/:listingId',
  WebListingDetail: 'l/:listingId',
  WebRoommateDetail: 'roommate/:userId',
  WebHostPricing: 'host/pricing',
  WebHostSubscription: 'host/subscription',
  WebCompatibilityMatrix: 'host/compatibility/:groupId',
  WebListingGroups: 'listing/:id/groups',
  WebGroupApartmentSuggestions: 'group/:id/suggestions',
  WebRequestJoinGroup: 'group/:id/request-join',
  WebJoinRequests: 'group/:id/join-requests',
  WebGroupInvite: 'group-invite/:id',
  WebGroupInfo: 'group/:id/info',
  WebRoommateGroupDetail: 'group/:id/detail',
  WebApartmentGroup: 'groups/apartment',
  WebNewGroup: 'groups/new',
  WebOpenGroups: 'groups/open',
  WebGroupSwipe: 'groups/swipe',
  WebHostShowings: 'host/showings',
  WebHostInviteGroups: 'host/invite-groups',
  WebListingPerformance: 'host/performance',
  WebListingBoost: 'host/listings/:listingId/boost',
  WebBoostPacks: 'host/boosts/packs',
  WebProfileBoost: 'profile/boost',
  WebSuperMessages: 'settings/super-messages',
  BoostInviteCode: 'profile/invite-code',
  WebInviteFriends: 'invite-friends',
  WebDownloadData: 'account/download-data',
  WebHostOnboarding: 'host/onboarding',
  WebComparativeInsights: 'host/insights/compare',
  WebInquiryTrends: 'host/insights/inquiries',
  WebRevenueOverview: 'host/insights/revenue',
  WebBillingHistory: 'billing/history',
  WebGroupMatches: 'host/group-matches',
  WebGroupOutreach: 'host/outreach',
  WebRenterGroupDetail: 'host/groups/:id',
  WebInviteRoommates: 'invite-roommates',
  WebPromoteAdmin: 'groups/:id/promote-admin',
  WebOnboarding: 'onboarding',
  WebSharedMedia: 'chat/:id/media',
  WebMoveInCheckIn: 'move-in/check-in',
  WebMoveInSuccess: 'move-in/success',
  WebPrivacySecurity: 'settings/privacy-security',
  WebAboutInApp: 'about-app',
  WebCompanyGroupInvite: 'company/group-invite/:id',
  WebHostBrowseRenters: 'host/browse-renters',
  WebPlans: 'plans',
  WebPlanComparison: 'upgrade',
  WebApartmentPreferences: 'preferences/apartment',
  WebOccupationPicker: 'preferences/occupation',
  WebManageSubscription: 'profile/subscription',
  WebPaymentMethods: 'profile/payment',
  WebRoommateOnboarding: 'onboarding/roommate',
  WebPlaceSeekerOnboarding: 'onboarding/place-seeker',
  WebAcceptGroupInvite: 'groups/accept',
  WebAgentDashboard: 'agent',
  WebAgentGroups: 'agent/groups',
  WebAgentBuildGroup: 'agent/build-group',
  WebAgentShortlists: 'agent/shortlists',
  WebAgentBrowseRenters: 'agent/browse-renters',
  WebAgentChat: 'agent/messages',
  WebAgentSettings: 'agent/settings',
  WebAgentAIPairing: 'agent/ai-pairing',
  WebAgentGroupDetail: 'agent/group',
  WebAgentOnboarding: 'agent/onboarding',
  WebAgentRevenue: 'agent/revenue',
  WebAgentTopAgent: 'agent/top-agent',
  WebCompanyDashboard: 'company',
  WebCompanyPipeline: 'company/pipeline',
  WebCompanyListings: 'company/listings',
  WebCompanyListingsLegacy: 'company/properties',
  WebCompanyTeam: 'company/team',
  WebAssignListings: 'company/team/:id/assign',
  WebCompanyAnalytics: 'company/analytics',
  WebCompanyMessages: 'company/messages',
  WebCompanySettings: 'company/settings',
  WebCompanyBrowseRenters: 'company/browse-renters',
  WebCompanyGroups: 'company/groups',
  WebCompanyRevenue: 'company/revenue',
  WebCompanyAIPair: 'company/ai-pair',
  WebCompanyOnboarding: 'company/onboarding',
  WebCompanyProfile: 'company/profile',
};

type UnlinkedPath = string | { path: string; alias?: readonly string[] };
const pathOf = (p: UnlinkedPath): string => (typeof p === 'string' ? p : p.path);

export const WEB_ROUTE_PATHS: Record<string, string> = {
  ...LINKED,
  ...Object.fromEntries(
    Object.entries(UNLINKED_WEB_SCREEN_PATHS as Record<string, UnlinkedPath>).map(([screen, p]) => [screen, pathOf(p)]),
  ),
};

/** CTO-69: stable URL for license verification (registered directly in App.tsx linking). */
export const PROFILE_MENU_STABLE_PATHS: Record<string, string> = {
  LicenseVerification: 'license-verification',
};

/** CTO-69: old screen-name URLs (e.g. /WebMyListings) keep resolving after the stable URLs were added. */
const OLD_SCREEN_NAME_PATHS: [string, string][] = Object.entries(
  UNLINKED_WEB_SCREEN_PATHS as Record<string, UnlinkedPath>,
).flatMap(([screen, p]) => (typeof p === 'string' ? [] : (p.alias ?? []).map((a) => [screen, a] as [string, string])));

const ALL_ROUTE_PATHS: [string, string][] = [
  ...Object.entries(WEB_ROUTE_PATHS),
  ...Object.entries(PROFILE_MENU_STABLE_PATHS),
  ...OLD_SCREEN_NAME_PATHS,
];

/** Never resume into auth pages after signing in. */
const EXCLUDED_FIRST_SEGMENTS = new Set(['login', 'signup', 'auth', 'forgot-password', 'webforgotpassword']);

export interface WebRouteTarget { screen: string; params?: Record<string, any> }

function segments(p: string): string[] {
  return p.replace(/^\/+/, '').replace(/\/+$/, '').split('/').filter(Boolean);
}

/** Match a safe relative path (already sanitized) to a web screen. Returns null when nothing matches. */
export function matchWebRoutePath(path: string): WebRouteTarget | null {
  const [pathname, ...rest] = path.split('?');
  const query = rest.length ? rest.join('?') : '';
  const parts = segments(pathname);
  if (parts.length === 0) return null;
  let first = parts[0].toLowerCase();
  try { first = decodeURIComponent(first).toLowerCase(); } catch { /* keep */ }
  if (EXCLUDED_FIRST_SEGMENTS.has(first)) return null;

  const queryParams: Record<string, string> = {};
  if (query) {
    for (const pair of query.split('&')) {
      if (!pair) continue;
      const eq = pair.indexOf('=');
      const k = eq >= 0 ? pair.slice(0, eq) : pair;
      const v = eq >= 0 ? pair.slice(eq + 1) : '';
      try { queryParams[decodeURIComponent(k)] = decodeURIComponent(v.replace(/\+/g, ' ')); } catch { /* skip */ }
    }
  }

  const entries = ALL_ROUTE_PATHS;
  // Static routes first (so 'events/new' wins over 'events/:id'), then parameterized ones.
  const ordered = [...entries.filter(([, p]) => !p.includes(':')), ...entries.filter(([, p]) => p.includes(':'))];
  for (const [screen, pattern] of ordered) {
    const pat = segments(pattern);
    if (pat.length !== parts.length) continue;
    const params: Record<string, any> = {};
    let ok = true;
    for (let i = 0; i < pat.length; i += 1) {
      if (pat[i].startsWith(':')) {
        try { params[pat[i].slice(1)] = decodeURIComponent(parts[i]); } catch { params[pat[i].slice(1)] = parts[i]; }
      } else if (pat[i].toLowerCase() !== parts[i].toLowerCase()) {
        ok = false;
        break;
      }
    }
    if (!ok) continue;
    const all = { ...queryParams, ...params };
    return Object.keys(all).length ? { screen, params: all } : { screen };
  }
  return null;
}
