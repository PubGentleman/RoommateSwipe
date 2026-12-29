# Rhome native screen coverage (Maestro E2E, iOS Simulator + Android Emulator) with 4-surface parity

Base: `origin/main` 7acac010, branch `feat/ios-simulator-e2e-suite`. Audited every screen file outside `screens/web/**` (plus `screens/auth/SignUpFlow.tsx`, which is a screen rendered inside Login).

## Summary

- Screen files audited: **148**
- admin-gated: 13
- conditional: 68
- covered: 36
- dead/deprecated: 14
- gate: 4
- legal-hold: 12
- web-only: 1
- Reachable native screens (excluding dead/deprecated/web-only): **133**, of which mapped to a flow: **120**

Status meanings: **covered** = flow opens and asserts the screen; **conditional** = flow opens it only when the entry/data exists for the test account (empty states are screenshotted, not failed) or it is documented as needing a special link; **gate** = shown only for accounts in that boot state; **legal-hold** = verified as "Coming soon" / unreachable; **admin-gated** = admin role only; **dead/deprecated** = not registered in any native navigator.

Boot order verified by flow 00 (RootNavigator.tsx): signed-out Login ("Welcome back"; upcoming Option H1 WelcomeHeroScreen will come first) -> Sign In / Create Account -> Birthday Gate if triggered -> "Before you start" Consent Gate (Terms of Service & Privacy Policy click-through) -> onboarding gates -> app.

Web-only files under `screens/web/**` (187 files) are excluded from the native audit.

## Cross-platform notes

- The same `.maestro/` flows target native iOS and native Android: `appId: com.rhome.app` is also the Android package. Selectors use `testID` (iOS accessibility identifier / Android resource id) and visible text.
- `back` is Android-only in Maestro, so flows use `subflows/go-back.yaml`, which taps the in-app back control and falls back to Android hardware back or the iOS edge-swipe.
- Mobile web (390x844) and desktop web (1440x900) are checked with Playwright, not Maestro; the parity column maps each native screen to its web screen and route.
- **Messages:** Flow 05 (renter) and Flow 08 (host) both run `subflows/messages-thread-and-media.yaml`: inbox, open thread, composer, conversation media.
- **Joining groups:** Flow 04 covers Groups tabs, browse/open groups, group detail, request to join (opened, not sent), accept group invite (deep link when a test code is provided, never joined), join requests review, and group creation (opened, not submitted).

## Manifest

| Screen file | Status | Maestro flow(s) (iOS Simulator + Android Emulator) | Mobile web (390x844) / Desktop web (1440x900) parity | Notes |
|---|---|---|---|---|
| `screens/WebLandingScreen.tsx` | web-only | - | No dedicated web screen (native-only or shared component) | Imported by RootNavigator but never rendered; web marketing lives in screens/web/marketing. |
| `screens/admin/AdminAffiliatePayoutsScreen.tsx` | admin-gated | 12 | screens/web/admin/WebAdminConsoleScreen.tsx (/admin, /panel/*) | Admin console; tab registered only for role admin. Flow 12 verifies the Admin tab is hidden for renter/host accounts. |
| `screens/admin/AdminAffiliateReceiptsScreen.tsx` | admin-gated | 12 | screens/web/admin/WebAdminConsoleScreen.tsx (/admin, /panel/*) | Admin console; tab registered only for role admin. Flow 12 verifies the Admin tab is hidden for renter/host accounts. |
| `screens/admin/AdminAffiliateSummaryEmailsScreen.tsx` | admin-gated | 12 | screens/web/admin/WebAdminConsoleScreen.tsx (/admin, /panel/*) | Admin console; tab registered only for role admin. Flow 12 verifies the Admin tab is hidden for renter/host accounts. |
| `screens/admin/AdminDashboardScreen.tsx` | admin-gated | 12 | screens/web/admin/WebAdminConsoleScreen.tsx (/admin, /panel/*) | Admin console; tab registered only for role admin. Flow 12 verifies the Admin tab is hidden for renter/host accounts. |
| `screens/admin/AdminMarketingInquiriesScreen.tsx` | admin-gated | 12 | screens/web/admin/WebAdminConsoleScreen.tsx (/admin, /panel/*) | Admin console; tab registered only for role admin. Flow 12 verifies the Admin tab is hidden for renter/host accounts. |
| `screens/admin/AdminMarketingSmsScreen.tsx` | admin-gated | 12 | screens/web/admin/WebAdminConsoleScreen.tsx (/admin, /panel/*) | Admin console; tab registered only for role admin. Flow 12 verifies the Admin tab is hidden for renter/host accounts. |
| `screens/admin/AdminModerationScreen.tsx` | admin-gated | 12 | screens/web/admin/WebAdminConsoleScreen.tsx (/admin, /panel/*) | Admin console; tab registered only for role admin. Flow 12 verifies the Admin tab is hidden for renter/host accounts. |
| `screens/admin/AdminNotificationsScreen.tsx` | admin-gated | 12 | screens/web/admin/WebAdminConsoleScreen.tsx (/admin, /panel/*) | Admin console; tab registered only for role admin. Flow 12 verifies the Admin tab is hidden for renter/host accounts. |
| `screens/admin/AdminSettingsScreen.tsx` | admin-gated | 12 | screens/web/admin/WebAdminConsoleScreen.tsx (/admin, /panel/*) | Admin console; tab registered only for role admin. Flow 12 verifies the Admin tab is hidden for renter/host accounts. |
| `screens/admin/AdminSupportScreen.tsx` | admin-gated | 12 | screens/web/admin/WebAdminConsoleScreen.tsx (/admin, /panel/*) | Admin console; tab registered only for role admin. Flow 12 verifies the Admin tab is hidden for renter/host accounts. |
| `screens/admin/AdminUsersScreen.tsx` | admin-gated | 12 | screens/web/admin/WebAdminConsoleScreen.tsx (/admin, /panel/*) | Admin console; tab registered only for role admin. Flow 12 verifies the Admin tab is hidden for renter/host accounts. |
| `screens/admin/LicenseReviewQueueScreen.tsx` | dead/deprecated | - | screens/web/admin/WebAdminConsoleScreen.tsx (/admin, /panel/*) | Admin license review queue, only referenced by tests; not registered. |
| `screens/admin/ModerationQueueScreen.tsx` | admin-gated | 12 | screens/web/admin/WebAdminConsoleScreen.tsx (/admin, /panel/*) | Admin console; tab registered only for role admin. Flow 12 verifies the Admin tab is hidden for renter/host accounts. |
| `screens/admin/PromotionsScreen.tsx` | admin-gated | 12 | screens/web/admin/WebAdminConsoleScreen.tsx (/admin, /panel/*) | Admin console; tab registered only for role admin. Flow 12 verifies the Admin tab is hidden for renter/host accounts. |
| `screens/auth/BirthdayGateScreen.tsx` | gate | 00, sign-in subflows | BirthdayGateScreen (shared) (gate, no route) | Boot step 3. Asserted via birthday-gate testID; if shown for a test account the flow fails and records a screenshot. |
| `screens/auth/ConsentGateScreen.tsx` | covered | 00, dismiss-consent-gate subflow | ConsentGateScreen (shared, D3) (gate, no route) | Boot step 4 "Before you start": Terms / Privacy / Fair Housing click-through, agree, Continue (only when the account has not accepted). |
| `screens/auth/ForgotPasswordScreen.tsx` | covered | 00 | screens/web/WebForgotPasswordScreen (/forgot-password) | Opened from "Forgot password?". |
| `screens/auth/LoginScreen.tsx` | covered | 00, 01, 08 | screens/web/WebLoginScreen (/login) | Signed-out entry ("Welcome back"). Native has no Welcome screen on 7acac010; Option H1 WelcomeHeroScreen will precede it. |
| `screens/auth/NewPasswordScreen.tsx` | conditional | 00 (documented) | screens/web/WebNewPasswordScreen (/auth/new-password) | Only reachable from a real password-recovery email link (passwordRecoveryMode). Not exercised without a live recovery link. |
| `screens/auth/ResetEmailSentScreen.tsx` | covered | 00 | screens/web/WebResetEmailSentScreen (/auth/reset-sent) | Shown after Send Reset Link. |
| `screens/auth/SignUpFlow.tsx` | covered | 00, 01, 08 | screens/web/WebSignUpScreen (/signup) | Not named *Screen; rendered inside LoginScreen. Role choice + renter/host sign-up form, no account created. |
| `screens/auth/UpdateRequiredScreen.tsx` | conditional | - | No dedicated web screen (native-only or shared component) | Only rendered when the installed build is below the server minimum version. |
| `screens/auth/VerificationPendingScreen.tsx` | conditional | 00 (documented) | screens/web/WebVerificationPendingScreen (/verification pending) | Only shown right after a new sign-up that requires email verification; suite never creates accounts. |
| `screens/host/AgentGroupBuilderScreen.tsx` | legal-hold | - | No dedicated web screen (native-only or shared component) | Registered for agent role only (legal hold). |
| `screens/host/AgentGroupDetailScreen.tsx` | legal-hold | - | screens/web/agent/WebAgentGroupDetailScreen.tsx | Agent role only (legal hold). |
| `screens/host/AgentGroupsScreen.tsx` | dead/deprecated | - | screens/web/agent/WebAgentGroupsScreen.tsx | Not imported by any navigator (agent groups route renders AgentToolsComingSoonScreen). |
| `screens/host/ApplicationsScreen.tsx` | dead/deprecated | - | screens/web/WebApplicationsScreen.tsx | Deprecated: Applications tab replaced by Inquiries (Dec 27 2026); not imported. |
| `screens/host/AssignListingsScreen.tsx` | legal-hold | - | screens/web/company/WebAssignListingsScreen.tsx | Company role only (legal hold). |
| `screens/host/BoostManagementScreen.tsx` | conditional | 11 | screens/web/WebBoostManagementScreen.tsx | Boosts. |
| `screens/host/BrowseRenterGroupsScreen.tsx` | conditional | 11 | screens/web/WebBrowseRenterGroupsScreen.tsx | Host groups. |
| `screens/host/BrowseRentersScreen.tsx` | conditional | 11 | host/WebHostBrowseRentersScreen (/host/browse-renters) | Browse renters (feature flag). |
| `screens/host/CompanyFillPipelineScreen.tsx` | legal-hold | - | No dedicated web screen (native-only or shared component) | Company role only (legal hold). |
| `screens/host/CompanyListingAIScreen.tsx` | legal-hold | - | No dedicated web screen (native-only or shared component) | Company role only (legal hold). |
| `screens/host/ComparativeInsightsScreen.tsx` | conditional | 11 | screens/web/WebComparativeInsightsScreen.tsx | Analytics. |
| `screens/host/CreateEditListingScreen.tsx` | conditional | 08 | screens/web/WebCreateListingScreen (host listing create/edit) | Create (Add Listing) and Edit wizard; opened, never published. |
| `screens/host/HostAnalyticsScreen.tsx` | conditional | 11 | screens/web/WebHostAnalyticsScreen.tsx | Dashboard analytics. |
| `screens/host/HostDashboardScreen.tsx` | covered | 08, 11 | screens/web/WebHostDashboardScreen.tsx | Host Dashboard tab. |
| `screens/host/HostGroupMatchesScreen.tsx` | conditional | 11 | screens/web/WebGroupMatchesScreen (/host/group-matches) | Group matches / Pi matched groups. |
| `screens/host/HostGroupOutreachScreen.tsx` | conditional | 11 | screens/web/WebGroupOutreachScreen (/host/outreach) | Listing outreach. |
| `screens/host/HostInquiriesScreen.tsx` | covered | 08 | screens/web/WebHostInquiriesScreen.tsx | Inquiries tab. |
| `screens/host/HostListingDetailScreen.tsx` | conditional | 08 | screens/web/WebHostListingDetailScreen.tsx | Needs a listing. |
| `screens/host/HostPricingScreen.tsx` | conditional | 11 | screens/web/WebHostPricingScreen.tsx | Host pricing. |
| `screens/host/HostRenterGroupDetailScreen.tsx` | conditional | 11 | screens/web/WebRenterGroupDetailScreen (/host/groups/:id) | Host view of renter group. |
| `screens/host/HostSubscriptionScreen.tsx` | covered | 08 | screens/web/WebHostSubscriptionScreen.tsx | Host Plans; asserts no "Free forever". |
| `screens/host/InquiryTrendsScreen.tsx` | conditional | 11 | screens/web/WebInquiryTrendsScreen.tsx | Dashboard > Trends. |
| `screens/host/InviteExistingRoommatesScreen.tsx` | conditional | 11 | screens/web/WebInviteRoommatesScreen (/invite-roommates) | Invite existing roommates. |
| `screens/host/JoinTeamScreen.tsx` | conditional | - | screens/web/WebJoinTeamScreen.tsx | Only via a team invite deep link (join-team/:id). |
| `screens/host/ListingBoostScreen.tsx` | conditional | 11 | screens/web/WebListingBoostScreen.tsx | Boost to get noticed. |
| `screens/host/ListingPerformanceScreen.tsx` | conditional | 11 | screens/web/WebListingPerformanceScreen.tsx | My Listings > View Stats. |
| `screens/host/MyListingsScreen.tsx` | covered | 08 | screens/web/WebMyListingsScreen.tsx | My Listings tab (host landing). |
| `screens/host/PiClaimedGroupDetailScreen.tsx` | conditional | 11 | screens/web/WebPiGroupDetailScreen (/host/pi-groups/:id) | Pi claimed group. |
| `screens/host/PiMatchedGroupsScreen.tsx` | dead/deprecated | - | No dedicated web screen (native-only or shared component) | Not imported; PiMatchedGroups route renders HostGroupMatchesScreen. |
| `screens/host/PricingScreen.tsx` | dead/deprecated | - | screens/web/marketing/WebPricingScreen.tsx | Only referenced by tests/planConsistency.test.ts; not registered. |
| `screens/host/RenterCompatibilityScreen.tsx` | conditional | 11 | No dedicated web screen (native-only or shared component) | From renter profile. |
| `screens/host/RenterProfileDetailScreen.tsx` | conditional | 11 | screens/web/WebRenterProfileDetailScreen.tsx | From Browse Renters. |
| `screens/host/RevenueOverviewScreen.tsx` | conditional | 11 | screens/web/WebRevenueOverviewScreen.tsx | Analytics. |
| `screens/host/TeamManagementScreen.tsx` | legal-hold | - | screens/web/WebTeamManagementScreen.tsx | Company role only (legal hold). |
| `screens/host/TopUpScreen.tsx` | dead/deprecated | - | No dedicated web screen (native-only or shared component) | Not imported by any navigator. |
| `screens/host/onboarding/HostAgentSetupScreen.tsx` | legal-hold | 08 | No dedicated web screen (native-only or shared component) | Agent setup unreachable while Agent is "Coming soon". |
| `screens/host/onboarding/HostCompanySetupScreen.tsx` | legal-hold | 08 | No dedicated web screen (native-only or shared component) | Company setup unreachable while Company is "Coming soon". |
| `screens/host/onboarding/HostTypeSelectScreen.tsx` | gate | 08 | screens/web/WebHostOnboardingScreen (/host/onboarding) | Host Role Select: Live-in Host / Landlord active; Licensed Agent & Management Company "Coming soon". |
| `screens/renter/AIAssistantScreen.tsx` | covered | 06, 07 | screens/web/WebAIAssistantScreen (/ai-assistant) | Pi Daily Feed via top-right Pi button and drawer. |
| `screens/renter/ApartmentGroupScreen.tsx` | conditional | 10 | screens/web/WebApartmentGroupScreen.tsx | Apartment-group variant of My Group. |
| `screens/renter/DiscoverScreen.tsx` | covered | 02 | screens/web/WebDiscoverScreen (/discover) | Places tab container. |
| `screens/renter/ExploreScreen.tsx` | covered | 02, 02b, 06, 07 | screens/web/WebExploreScreen + WebListingDetailScreen (Apartment Detail) (/explore, listing/:listingId) | Places feed, filter pills, carousel, Apartment Detail modal (02b), Pi card, Fair Housing footer link. |
| `screens/renter/GroupApartmentSuggestionsScreen.tsx` | conditional | 10 | screens/web/WebGroupApartmentSuggestionsScreen.tsx | Group apartment suggestions. |
| `screens/renter/GroupInviteAcceptScreen.tsx` | conditional | 04, 10 | screens/web/WebAcceptGroupInviteScreen (/groups/accept?code=) | Accept group invite via rhome://groups/accept?code=...; Flow 04 opens it when RHOME_TEST_GROUP_INVITE_CODE is set and never taps Join Group. |
| `screens/renter/GroupRequestReviewScreen.tsx` | conditional | 04, 10 | screens/web/WebJoinRequestsScreen (/group/:id/join-requests) | Needs a pending join request. |
| `screens/renter/GroupRequestScreen.tsx` | conditional | 04, 10 | screens/web/WebRequestJoinGroupScreen (/group/:id/request-join) | Request to join a group. |
| `screens/renter/GroupSetupScreen.tsx` | conditional | 10 | screens/web/WebGroupSetupScreen.tsx | Needs a group the user administers. |
| `screens/renter/GroupsScreen.tsx` | covered | 04, 10 | screens/web/WebGroupsScreen.tsx | Groups tab: My Groups / Discover / Create. |
| `screens/renter/HostPublicProfileScreen.tsx` | conditional | 02b (documented) | screens/web/WebHostPublicProfileScreen.tsx | Opened from the host row on Apartment Detail. |
| `screens/renter/InviteFriendsScreen.tsx` | conditional | 10 | screens/web/WebInviteFriendsScreen (group invite friends) | Group invite friends (renter variant). |
| `screens/renter/MatchPrioritiesScreen.tsx` | conditional | 09 | screens/web/WebMatchPrioritiesScreen.tsx | Match Priorities (renter). |
| `screens/renter/MoveInCheckinScreen.tsx` | conditional | - | screens/web/WebMoveInCheckInScreen (/move-in/check-in) | Opened from a move-in notification only. |
| `screens/renter/MoveInSuccessScreen.tsx` | conditional | - | screens/web/WebMoveInSuccessScreen.tsx | Follows Move-In Check-in. |
| `screens/renter/MyApartmentsScreen.tsx` | conditional | 05 | screens/web/WebMyApartmentsScreen.tsx | Registered in Messages stack. |
| `screens/renter/MyGroupScreen.tsx` | conditional | 10 | screens/web/WebMyGroupScreen.tsx | Only when the renter belongs to a group. |
| `screens/renter/OpenGroupsScreen.tsx` | conditional | 04, 10 | screens/web/WebOpenGroupsScreen.tsx | "Find a Group to Join". |
| `screens/renter/PiAutoMatchSettingsScreen.tsx` | conditional | 10 | screens/web/WebPiAutoMatchSettingsScreen.tsx | From "Enable Pi Auto-Match" on Groups. |
| `screens/renter/PiGroupInviteScreen.tsx` | conditional | 10 | screens/web/WebPiInviteScreen (/pi-invite/:id) | Needs a Pi group invite. |
| `screens/renter/PiReplacementVoteScreen.tsx` | conditional | 10 | screens/web/WebPiReplacementVoteScreen.tsx | Needs an active Pi replacement vote. |
| `screens/renter/ProfileViewsScreen.tsx` | conditional | 09 | screens/web/WebProfileViewsScreen.tsx | Profile stats. |
| `screens/renter/RoommatesScreen.tsx` | covered | 03 | screens/web/WebRoommatesScreen + WebRoommateDetailScreen (/roommates, roommate/:userId) | Roommates deck + Roommate Detail (03b). Hidden for whole-apartment / have_group renters. |
| `screens/renter/SavedListingsScreen.tsx` | covered | 07 | screens/web/WebSavedListingsScreen.tsx | Drawer > Saved / Shortlist. |
| `screens/renter/SavedSearchesScreen.tsx` | dead/deprecated | - | screens/web/WebSavedSearchesScreen.tsx | Not imported by any navigator. |
| `screens/renter/WhatAreYouLookingForScreen.tsx` | gate | 01 | screens/web/WebWhatAreYouLookingForScreen (gate) | Renter intent gate after consent, only while apartment_search_type is unset. |
| `screens/renter/onboarding/PlaceSeekerOnboardingScreen.tsx` | dead/deprecated | - | screens/web/WebPlaceSeekerOnboardingScreen.tsx | Legacy onboarding, not imported. |
| `screens/renter/onboarding/RoommateOnboardingScreen.tsx` | dead/deprecated | - | screens/web/WebRoommateOnboardingScreen.tsx | Legacy onboarding, not imported. |
| `screens/shared/AIGroupInviteScreen.tsx` | conditional | 10 | screens/web/WebAiGroupInviteScreen (/ai-invite/:id) | Needs a Pi/AI group invite. |
| `screens/shared/AboutScreen.tsx` | covered | 07 | screens/web/WebAboutInAppScreen (/about-app) | Profile > About Rhome. |
| `screens/shared/ActivityFeedScreen.tsx` | conditional | 11 | screens/web/WebActivityFeedScreen.tsx | Activity feed. |
| `screens/shared/AffiliateApplyScreen.tsx` | dead/deprecated | - | screens/web/WebAffiliateApplyScreen.tsx | Not registered on native; route renders AffiliateComingSoonScreen. |
| `screens/shared/AffiliateComingSoonScreen.tsx` | legal-hold | 12 (documented) | AffiliateComingSoonScreen (shared on web routes /affiliate, /affiliate/apply) | Native Affiliate Apply/Dashboard/Payout routes render this Coming soon screen. |
| `screens/shared/AffiliateDashboardScreen.tsx` | dead/deprecated | - | screens/web/WebAffiliateDashboardScreen.tsx | Not registered on native; route renders AffiliateComingSoonScreen. |
| `screens/shared/AffiliatePayoutDetailScreen.tsx` | dead/deprecated | - | No dedicated web screen (native-only or shared component) | Not registered on native; route renders AffiliateComingSoonScreen. |
| `screens/shared/AgentToolsComingSoonScreen.tsx` | legal-hold | 08, 12 | AgentToolsComingSoonScreen (shared on agent/company web routes) | Agent/Company tools Coming soon. |
| `screens/shared/ApartmentPreferencesScreen.tsx` | conditional | 10 | screens/web/WebApartmentPreferencesScreen.tsx | Group apartment preferences. |
| `screens/shared/AppearanceSettingsScreen.tsx` | dead/deprecated | - | No dedicated web screen (native-only or shared component) | Not imported; Appearance is inline on native Profile. |
| `screens/shared/BackgroundCheckScreen.tsx` | conditional | - | screens/web/WebBackgroundCheckScreen.tsx | Opened from a background-check notification only. |
| `screens/shared/BillingHistoryScreen.tsx` | covered | 09 | screens/web/WebBillingHistoryScreen.tsx | Billing History. |
| `screens/shared/BlockedUsersScreen.tsx` | covered | 07 | screens/web/WebBlockedUsersScreen.tsx | Privacy & Safety > Blocked Users. |
| `screens/shared/ChatScreen.tsx` | conditional | 05, 08 | screens/web/WebChatScreen (messages thread) | Conversation thread + composer, renter (05) and host (08); needs at least one conversation. |
| `screens/shared/CompanyGroupInviteScreen.tsx` | legal-hold | 10 (documented) | company/WebCompanyGroupInviteScreen (/company/group-invite/:id) | Company tools are on the Dec 2 legal hold. |
| `screens/shared/ConversationMediaScreen.tsx` | conditional | 05, 08 | screens/web/WebSharedMediaScreen (/chat/:id/media) | Shared Media from the thread header ("View shared media"). |
| `screens/shared/CreateEventScreen.tsx` | conditional | 10 | screens/web/WebCreateEventScreen.tsx | Event creation entry. |
| `screens/shared/CreateGroupScreen.tsx` | covered | 04 | screens/web/WebNewGroupScreen / WebStreamlinedCreateGroupScreen (/groups/new) | Create tab / Create Group (opened, not submitted). |
| `screens/shared/DiagnosticScreen.tsx` | conditional | - | screens/web/WebDiagnosticScreen.tsx | Registered in Profile stack; no visible consumer entry found. |
| `screens/shared/DownloadDataScreen.tsx` | covered | 07 | screens/web/WebDownloadDataScreen.tsx | Privacy & Safety > Download My Data. |
| `screens/shared/EventDetailScreen.tsx` | conditional | 10 | screens/web/WebEventDetailScreen.tsx | Needs an event. |
| `screens/shared/EventsScreen.tsx` | conditional | 10 | screens/web/WebEventsScreen.tsx | Events list. |
| `screens/shared/FairHousingScreen.tsx` | covered | 00, 07, consent subflow | screens/shared/FairHousingScreen.tsx (shared; /fair-housing) | Legal (Fair Housing Disclaimer). |
| `screens/shared/GroupInfoScreen.tsx` | conditional | 04, 10 | screens/web/WebGroupInfoScreen.tsx | Group detail; needs a group. |
| `screens/shared/GroupInviteScreen.tsx` | conditional | 10 | screens/web/WebGroupInviteScreen.tsx | Needs a group the user administers. |
| `screens/shared/HostReviewsScreen.tsx` | conditional | 02b (documented) | screens/web/WebHostReviewsScreen.tsx | Host reviews modal from Apartment Detail / Host Public Profile. |
| `screens/shared/InterestedUsersScreen.tsx` | conditional | 10 | screens/web/WebInterestedUsersScreen.tsx | Group admin only. |
| `screens/shared/InviteFriendsScreen.tsx` | covered | 07 | screens/web/WebInviteFriendsScreen / WebReferralInviteScreen (/invite/:code) | Profile > Invite Friends. |
| `screens/shared/LicenseVerificationScreen.tsx` | legal-hold | - | No dedicated web screen (native-only or shared component) | Only referenced by tests; agent license flow on legal hold. |
| `screens/shared/LifestyleQuestionsScreen.tsx` | conditional | 07/09 | screens/web/WebLifestyleQuestionsScreen.tsx | Lifestyle Questions row. |
| `screens/shared/ListingGroupsScreen.tsx` | conditional | 10 | screens/web/WebListingGroupsScreen.tsx | Needs a listing linked to groups. |
| `screens/shared/ManageSubscriptionScreen.tsx` | conditional | 09 | screens/web/WebManageSubscriptionScreen.tsx | Manage subscription. |
| `screens/shared/MatchesListScreen.tsx` | conditional | 09 | screens/web/WebMatchesListScreen.tsx | Profile stats > Matches. |
| `screens/shared/MessagesScreen.tsx` | covered | 05, 08 | screens/web/WebMessagesScreen.tsx | Messages inbox, renter (05) and host (08). |
| `screens/shared/MyInterestsScreen.tsx` | covered | 07 | screens/web/WebMyInterestsScreen.tsx | Profile > My Interests. |
| `screens/shared/MyRenterReviewsScreen.tsx` | covered | 07 | screens/web/WebRenterReviewsScreen (/profile/my-reviews) | Profile > My Reviews. |
| `screens/shared/MyReportsScreen.tsx` | covered | 07 | screens/web/WebMyReportsScreen.tsx | Privacy & Safety > My Reports. |
| `screens/shared/NotificationPreferencesScreen.tsx` | conditional | 07 | screens/web/WebNotificationPreferencesScreen.tsx | From Notifications header. |
| `screens/shared/NotificationsScreen.tsx` | covered | 07 | screens/web/WebNotificationsScreen.tsx | Profile > Notifications. |
| `screens/shared/OccupationPickerScreen.tsx` | conditional | 09 | screens/web/WebOccupationPickerScreen.tsx | Root modal opened from questionnaire occupation field. |
| `screens/shared/OnboardingScreen.tsx` | dead/deprecated | - | screens/web/WebOnboardingScreen.tsx | Legacy onboarding carousel, not imported. |
| `screens/shared/PaymentScreen.tsx` | conditional | 09 | screens/web/WebPaymentMethodsScreen (/profile/payment) | Payment Methods. |
| `screens/shared/PlanComparisonScreen.tsx` | covered | 09 | screens/web/WebPlanComparisonScreen.tsx | Compare Plans. |
| `screens/shared/PlanSelectionScreen.tsx` | gate | 01 (documented) | screens/web/WebOnboardingScreen (plan step) (/onboarding) | Onboarding plan step, only while onboarding_step = plan. |
| `screens/shared/PlansScreen.tsx` | covered | 09 | screens/web/WebPlansScreen.tsx | Renter plans. |
| `screens/shared/PrivacyPolicyScreen.tsx` | covered | 00, 07, consent subflow | screens/web/WebPrivacyPolicyScreen.tsx | Legal. |
| `screens/shared/PrivacySecurityScreen.tsx` | covered | 07 | screens/web/WebPrivacySecurityScreen.tsx | Profile > Privacy & Safety. |
| `screens/shared/ProfileQuestionnaireScreen.tsx` | covered | 01 | screens/web/WebProfileQuestionnaireScreen.tsx | Onboarding gate for unfinished profiles; also Edit Profile from Profile. |
| `screens/shared/ProfileScreen.tsx` | covered | 01, 07, 08, 09 | screens/web/WebProfileScreen + WebSettingsScreen (/profile, settings) | Profile + Settings & Support section (native settings home). |
| `screens/shared/PromoteAdminScreen.tsx` | conditional | 10 | screens/web/WebPromoteAdminScreen.tsx | Group admin only. |
| `screens/shared/PropertyReviewsScreen.tsx` | conditional | 02b (documented) | screens/web/WebPropertyReviewsScreen.tsx | Reviews modal from Apartment Detail. |
| `screens/shared/RedeemPromoScreen.tsx` | covered | 09 | screens/web/WebRedeemPromoScreen.tsx | Redeem Code. |
| `screens/shared/RenterReviewsScreen.tsx` | conditional | 11 | screens/web/WebRenterReviewsScreen.tsx | Dashboard > My Reviews (host). |
| `screens/shared/TermsOfServiceScreen.tsx` | covered | 00, 07, consent subflow | screens/web/WebTermsOfServiceScreen.tsx | Legal. |
| `screens/shared/TestimonialsScreen.tsx` | conditional | 07 | screens/web/WebTestimonialsScreen.tsx | From My Reviews. |
| `screens/shared/VerificationScreen.tsx` | covered | 07, 11 | screens/web/WebVerificationScreen.tsx | Profile > Verify Identity. |
| `screens/shared/WhoLikedMeScreen.tsx` | conditional | 09 | screens/web/WebWhoLikedMeScreen.tsx | Profile stats > Likes. |
| `screens/shared/WriteTestimonialScreen.tsx` | conditional | 07 | screens/web/WebWriteTestimonialScreen.tsx | From Testimonials. |
