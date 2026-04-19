# Overview

Rhome is a React Native mobile application designed to connect renters and hosts, streamlining housing and roommate searches. It features a role-based, swipe-based matching system, AI-powered matching, property listings, group functionalities, and secure communication. The project aims to become the leading platform for seamless housing and roommate discovery by offering enhanced smart match scoring, visual compatibility breakdowns, AI roommate insights, advanced search filters, interactive map views, and a gamified progress-based feature unlock system.

# User Preferences

Preferred communication style: Simple, everyday language.

**Code Organization Standards:**
- Always prefer simple solutions
- Avoid code duplication by checking existing implementations
- Keep files under 200-300 lines of code; refactor when exceeded
- Be careful to only make requested changes or well-understood related changes
- Never add stubbing or fake data patterns for dev/prod environments
- Maintain clean, organized codebase structure
- Avoid writing one-time scripts in persistent files

**Change Management:**
- When fixing bugs, exhaust all options with existing implementation before introducing new patterns
- If introducing new patterns, remove old implementation completely
- Never overwrite .env files without confirmation

# System Architecture

## Frontend

The application uses React Native, Expo, and TypeScript, with React Navigation for role-based access. It supports light/dark modes, animations with React Native Reanimated, and state management via React Context API and AsyncStorage. The web version includes a public-facing landing page and desktop-optimized layout with a `WebLayout` wrapper, `WebNavBar`, and `WebLandingScreen`. Tab navigators utilize bridge components for web-specific rendering.

**Public Landing Page (`screens/WebLandingScreen.tsx`)** is the marketing page at rhomeapp.io for unauthenticated web visitors. It is intentionally light-themed (independent of the in-app dark theme) using the brand palette: coral `#FF6B6B` + teal `#4ECDC4`. Sections: sticky nav, gradient hero with a phone-mockup match card and floating chips, stats strip, 6-card features grid, 3-step "How it works", testimonials, gradient CTA banner, and a 4-column footer. All colors are hardcoded inline (palette `C` constant) — do not wire it to `useTheme()`.

**Key Features:**

*   **Matching & Profiles:** Implements compatibility algorithms, interest tags, personality quizzes, and location matching. Features an enhanced smart match scoring system with user-customizable priority sliders, learned weights, visual compatibility breakdowns, AI-powered roommate insights, and dealbreaker pre-filtering. Users can set a work/school commute address for commute estimates.
*   **Role-Specific Features:**
    *   **Renter:** Offers swipe-based matching, 1-on-1 messaging, group management, advanced property search filters, saved properties, an AI Match Assistant, property reviews, chat scheduling, an "Renter Intent System," and an interactive map view with draw-to-search functionality.
    *   **Host:** Provides a dashboard for listing management (create, edit, delete, boost), inquiry handling, analytics, property review management, and group matches monetization. Supports Individual, Company, and Agent host types with features like Rhome Select Badge and Company Teams.
*   **User Onboarding & Engagement:** Features a streamlined onboarding flow, a tutorial carousel, profile completion nudges, a Welcome Tour with coach marks, and a progress-based feature unlock system.
*   **Group Functionality:** Supports group apartment voting and comparison, shared listings, couple & room-matching, and enhanced group messaging with features like @mentions, pinned messages, admin moderation, and read status tracking.
*   **Activity Feed:** A centralized `ActivityFeedScreen` surfaces new matches, group activity, listing price drops, and other events, featuring filter tabs, date-grouped sections, infinite scroll, real-time updates, and deep link navigation.
*   **Social Profiles & Sharing:** Includes shareable public profile cards, a testimonials system with approval flow, roommate resume export, and profile share tracking.
*   **Personalization:** Provides a Smart Recommendations Feed and an AI "For You" Feed that leverages user interactions for personalized listing suggestions.
*   **AI-Powered Enhancements:** Integrates an AI Assistant, AI-generated match explanations, listing suggestions, AI tools for agents/companies, AI-suggested meetups, AI Neighborhood Intelligence, and "Pi AI Matchmaker."
*   **Enhanced Chat:** Features message reactions, reply threading, voice messages, link previews, real-time typing indicators, and online/last-seen presence tracking. Supports media and file sharing with multi-image selection, compression, thumbnail generation, and a conversation media grid screen. Includes a host role identity system.
*   **Security & Safety:** Includes robust verification features (Instagram, multi-photo, identity, agent license), background checks, a block/report system, chat leakage detection, contact info protection, and a Trust Score system.
*   **Monetization & Management:** Features a Boost System for hosts to improve listing visibility, impression tracking, and tiered subscription plans.
*   **Account Management:** Includes soft-delete functionality and the ability for renters to pause their search profiles.
*   **Referral & Invite System:** A user-facing referral system allows users to invite friends and earn in-app credits, with a rewards ladder.
*   **Community Events & Meetups:** A full event system for creating, discovering, and RSVPing to community events.
*   **UI/UX:** Employs a consistent dark theme, collapsible/sticky headers, platform-specific interactions, a comprehensive location system with Area Info Cards, and supports Renter/Host mode switching.
*   **Preferences & Amenities:** Allows hosts to set gender preferences for listings and renters to specify household gender preferences. Features a centralized amenity system and a Host Badge System.
*   **Promotions & Promo Codes:** Implemented with `promotions`, `promo_codes`, and `promo_code_redemptions` tables, managed by `promoCodeService.ts`, and accessible via `PromotionsScreen.tsx` for admins and `RedeemPromoScreen.tsx` for users.
*   **Web Admin Dashboard:** A standalone HTML page (`web/admin.html`) provides a legacy admin interface for promotions management, accessed via `/admin`. A new in-app Admin Panel under `screens/web/admin/` shares `_shell.tsx` (purple-accented sidebar) and ships 8 routes: `/panel` (Dashboard), `/panel/users` (search/filter/suspend/ban/grant-premium), `/panel/moderation` (reports + photo moderation tabs), `/panel/queue` (severity/type triage), `/panel/promotions` (promo CRUD + bulk codes via `promoCodeService`), `/panel/notifications` (compose + delivery history via `adminService`), `/panel/support` (open/closed/archived support threads queried from `matches.is_support_thread`), and `/panel/settings` (feature flags via `app_config`). All admin screens are RLS-gated through `services/adminService.ts` + migration 109.
*   **Web Utilities:** Three additional in-app web pages: `WebApartmentPreferencesScreen` (`/preferences/apartment`, budget/move-in/lease/listing-type/room/neighborhoods form wired to `profileService.updateProfile`), `WebOccupationPickerScreen` (`/preferences/occupation`, category-grouped picker + custom entry, persists to `users.occupation`), and `WebPlanComparisonScreen` (`/upgrade`, monthly/yearly Free/Plus/Pro pricing comparison reading current tier from `subscriptionService.getSubscription`).
*   **Web Agent Mode:** Standalone web experience for licensed agents managing renter groups end-to-end. Lives under `screens/web/agent/` with shared `_shell.tsx` (AgentShell + AgentSidebar with blue "Agent Mode" badge) and 6 routes: `/agent` (Dashboard with stats, pipeline, activity, top groups), `/agent/groups` (Assembling/Invited/Active kanban), `/agent/build-group` (group setup form + AI-ranked renter picker), `/agent/shortlists` (per-group property shortlist with AI suggestions), `/agent/browse-renters` (filterable renter grid), and `/agent/messages` (group/host/renter chat). Sidebar includes a "Switch to Renter" entry that navigates to `/explore`. All screens are web-only (Platform.OS gated) and use the same coral/teal palette tokens as the rest of the web app.
*   **Web Parity Pages:** Nine in-app web screens added to close the parity gap with mobile, all routed in `navigation/RootNavigator.tsx` and linked in `App.tsx`:
    *   Community Events trio: `WebEventsScreen` (`/events`, Discover/My events tabs + RSVP cards), `WebEventDetailScreen` (`/events/:id`, hero + attendees grid + comment thread + sticky RSVP bar), `WebCreateEventScreen` (`/events/new`, 4-step wizard: Type → Details → When/where → Settings).
    *   Profile additions: `WebTestimonialsScreen` (`/profile/testimonials`, Received/Written tabs with Approve/Hide actions), `WebMyInterestsScreen` (`/profile/interests`, Received/Sent interest cards with match %), `WebLifestyleQuestionsScreen` (`/profile/lifestyle`, 6-question compatibility quiz with progress bar).
    *   Affiliate program: `WebAffiliateApplyScreen` (`/affiliate/apply`, gradient hero + perks + commission tiers table + application form), `WebAffiliateDashboardScreen` (`/affiliate`, KPIs + referral link + referrals table + payout history).
    *   Host-side: `WebRenterReviewsScreen` (`/host/renter-reviews`, summary card with star breakdown + Received/Pending/Written tabs + inline review composer with criteria stars).
    *   All use the shared `screens/web/_shell.tsx` exports (C, R, Card, Badge, Button, Avatar, H1/H2/H3, Sub, WebPage), reuse the coral/teal palette, and use `backgroundImage` (not `background:` shorthand) for web-only gradients to avoid React Native Web warnings.
*   **Web Company Mode:** Standalone web experience for property management companies overseeing multiple agents and listings. Lives under `screens/web/company/` with shared `_shell.tsx` (CompanyShell + CompanySidebar with orange "Company Mode" badge, palette `C` mirroring the Agent palette plus `danger`/`dangerLight`) and 7 routes: `/company` (Dashboard with KPIs, vacancy donut, revenue trend, agent performance table, recent activity), `/company/pipeline` (Urgent/Active/Filled kanban for vacancy tracking), `/company/properties` (filterable property grid by status), `/company/team` (seats/plan card, members table, pending invites, role permissions matrix), `/company/analytics` (placement KPIs, top neighborhoods, conversion funnel, monthly snapshot), `/company/messages` (inbox + thread view), and `/company/settings` (company profile, notifications, AI Auto-Fill toggle, billing, danger zone). Sidebar includes a "Switch to Renter" entry. All screens are web-only and reuse the marketing coral/teal palette.

## Mock Data

Mock data is gated by `__DEV__` so it loads only in Expo dev builds and never in TestFlight/production. `utils/mockData.ts` exports a small set of `MOCK_ROOMMATE_PROFILES` and `MOCK_PROPERTIES`, plus `buildMockGroupsForUser(userId, name)` and `buildMockConversationsForUser(userId, name)` factories that return Group/Conversation objects bound to the current user's id (so the user appears as a member / chat participant). `shouldLoadMockData()` returns `__DEV__`. `StorageService.initializeWithMockData()` seeds profiles + properties into AsyncStorage on first run when in dev and storage is empty. `StorageService.seedUserSpecificMockData(userId, name, role)` seeds 2 mock groups and 5 mock conversations for renters once per user (tracked by `@rhome/user_mock_seeded:<userId>` flag); skips hosts and prod. `forceReloadMockData()` remains a no-op. Production builds source all data exclusively from Supabase. `supabase/seed.sql` is empty.

## Backend

Supabase provides the complete backend infrastructure including:
*   **Auth:** Email/password authentication with Row Level Security (RLS).
*   **Database:** PostgreSQL with RLS and computed columns.
*   **Realtime:** Subscriptions for messaging, notifications, typing indicators, and online presence tracking.
*   **Push Notifications:** Handled by a service and Edge Functions.
*   **Storage:** For media assets.
*   **Edge Functions:** Used for webhooks, verification, payments, AI operations, and match calculations, with JWT validation for user-facing functions and HMAC/timing-safe comparison for webhooks/CRON functions.
*   **Neighborhood Knowledge Base:** A PostgreSQL table with pre-seeded data for NYC/NJ neighborhoods.

## Technical Decisions

The architecture includes a Babel module resolver, platform-specific UI, performance optimizations (React Native's New Architecture, React Compiler, Reanimated), robust error handling, separate stack navigators with history, and efficient data fetching. Profile editing is consolidated into `ProfileQuestionnaireScreen`. Type deduplication efforts have standardized field names and types across the database and application, for example, `preferred_neighborhoods` and `zip_code`. Server-side plan enforcement is implemented via `_shared/planEnforcement.ts` for Edge Functions.

# External Dependencies

*   Expo
*   React Native
*   React Navigation
*   @react-native-community/datetimepicker
*   React Native Reanimated
*   @stripe/stripe-react-native
*   react-native-purchases (RevenueCat)
*   @react-native-async-storage/async-storage
*   react-native-maps
*   react-native-google-places-autocomplete
*   react-native-webview
*   expo-audio
*   expo-apple-authentication
*   expo-auth-session
*   expo-crypto
*   expo-notifications
*   expo-device
*   Supabase
*   Claude (for AI operations)
*   Walk Score API
*   Overpass API
*   NYC Open Data