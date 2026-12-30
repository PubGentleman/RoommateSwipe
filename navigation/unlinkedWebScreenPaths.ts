/**
 * Signed-in web screens that have no custom URL in App.tsx linking config. React Navigation writes their URL as the
 * screen name (e.g. /WebMyListings), but incoming URLs only match configured paths, so a reload or typed link hit the
 * NotFound "*" route and showed "Page not found". Mapping each to its own name makes those URLs reload correctly.
 */
export const UNLINKED_WEB_SCREEN_PATHS = {
  // CTO-69: stable URL; the old /WebActivityFeed URL still resolves via alias.
  WebActivityFeed: { path: 'activity', alias: ['WebActivityFeed'] },
  WebApplications: 'WebApplications',
  WebBackgroundCheck: 'WebBackgroundCheck',
  // CTO-69: stable URL; the old /WebBlockedUsers URL still resolves via alias.
  WebBlockedUsers: { path: 'settings/blocked-users', alias: ['WebBlockedUsers'] },
  // CTO-69: stable URL; the old /WebBoostManagement URL still resolves via alias.
  WebBoostManagement: { path: 'host/boosts', alias: ['WebBoostManagement'] },
  WebBrowseRenterGroups: 'WebBrowseRenterGroups',
  WebChat: 'WebChat',
  WebCreateListing: 'WebCreateListing',
  WebForgotPassword: 'WebForgotPassword',
  WebGroupSetup: 'WebGroupSetup',
  // CTO-69: stable URL; the old /WebHostAnalytics URL still resolves via alias.
  WebHostAnalytics: { path: 'host/analytics', alias: ['WebHostAnalytics'] },
  WebHostGroupInvites: 'WebHostGroupInvites',
  // CTO-69: stable URL; the old /WebHostDashboard URL still resolves via alias.
  WebHostDashboard: { path: 'host/dashboard', alias: ['WebHostDashboard'] },
  // CTO-69: stable URL; the old /WebHostInquiries URL still resolves via alias.
  WebHostInquiries: { path: 'host/inquiries', alias: ['WebHostInquiries'] },
  WebHostPublicProfile: 'WebHostPublicProfile',
  // CTO-69: stable URL; the old /WebInterestedUsers URL still resolves via alias.
  WebInterestedUsers: { path: 'host/interested-renters', alias: ['WebInterestedUsers'] },
  // CTO-69: stable URL; the old /WebMatchPriorities URL still resolves via alias.
  WebMatchPriorities: { path: 'profile/match-priorities', alias: ['WebMatchPriorities'] },
  // CTO-69: stable URL; the old /WebMatchesList URL still resolves via alias.
  WebMatchesList: { path: 'matches', alias: ['WebMatchesList'] },
  WebMyApartments: 'WebMyApartments',
  WebMyGroup: 'WebMyGroup',
  // CTO-69: stable URL; the old /WebMyListings URL still resolves via alias.
  WebMyListings: { path: 'host/listings', alias: ['WebMyListings'] },
  // CTO-69: stable URL; the old /WebMyReports URL still resolves via alias.
  WebMyReports: { path: 'settings/my-reports', alias: ['WebMyReports'] },
  // CTO-69: stable URL; the old /WebNotificationPreferences URL still resolves via alias.
  WebNotificationPreferences: { path: 'settings/notifications', alias: ['WebNotificationPreferences'] },
  WebNotifications: 'WebNotifications',
  // CTO-69: stable URL; the old /WebProfileQuestionnaire URL still resolves via alias.
  WebProfileQuestionnaire: { path: 'profile/edit', alias: ['WebProfileQuestionnaire'] },
  // CTO-69: stable URL; the old /WebProfileViews URL still resolves via alias.
  WebProfileViews: { path: 'profile/views', alias: ['WebProfileViews'] },
  WebPropertyReviews: 'WebPropertyReviews',
  WebRedeemPromo: 'WebRedeemPromo',
  WebRenterProfileDetail: 'WebRenterProfileDetail',
  // CTO-69: stable URL; the old /WebSavedListings URL still resolves via alias.
  WebSavedListings: { path: 'saved/listings', alias: ['WebSavedListings'] },
  // CTO-69: stable URL; the old /WebSavedSearches URL still resolves via alias.
  WebSavedSearches: { path: 'saved/searches', alias: ['WebSavedSearches'] },
  WebTeamManagement: 'WebTeamManagement',
  WebVerificationPending: 'WebVerificationPending',
  // CTO-69: stable URL; the old /WebWhoLikedMe URL still resolves via alias.
  WebWhoLikedMe: { path: 'profile/who-liked-me', alias: ['WebWhoLikedMe'] },
  WebWriteTestimonial: 'WebWriteTestimonial',
} as const satisfies Record<string, string | { path: string; alias?: readonly string[] }>;
