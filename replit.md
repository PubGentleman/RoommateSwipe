# Overview

Rhome is a React Native mobile application connecting renters and hosts to streamline housing and roommate searches. It features a role-based, swipe-based matching system, AI-powered matching, property listings, group functionalities, and secure communication. The project aims to become the leading platform for seamless housing and roommate discovery through enhanced smart match scoring, visual compatibility breakdowns, AI roommate insights, advanced search filters, interactive map views, and a gamified progress-based feature unlock system.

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

The application is built with React Native, Expo, and TypeScript, using React Navigation for role-based access. It supports light/dark modes, animations with React Native Reanimated, and state management via React Context API and AsyncStorage. The web version includes a public-facing landing page and a desktop-optimized layout with specific web components and bridge components for tab navigators. The public landing page uses a distinct coral/teal brand palette and is intentionally light-themed.

**Key Features:**

*   **Matching & Profiles:** Implements compatibility algorithms, interest tags, personality quizzes, and location matching with an enhanced smart match scoring system, user-customizable priority sliders, AI-powered roommate insights, and dealbreaker pre-filtering. Commute address integration provides commute estimates.
*   **Role-Specific Features:**
    *   **Renter:** Swipe-based matching, 1-on-1 messaging, group management, advanced property search filters, saved properties, AI Match Assistant, property reviews, chat scheduling, an "Renter Intent System," and an interactive map with draw-to-search.
    *   **Host:** Dashboard for listing management (create, edit, delete, boost), inquiry handling, analytics, property review management, and group matches monetization. Supports Individual, Company, and Agent host types.
*   **User Onboarding & Engagement:** Streamlined onboarding, tutorial carousel, profile completion nudges, Welcome Tour, and a progress-based feature unlock system.
*   **Group Functionality:** Supports group apartment voting and comparison, shared listings, couple & room-matching, and enhanced group messaging with features like @mentions, pinned messages, and read status.
*   **Activity Feed:** Centralized `ActivityFeedScreen` for new matches, group activity, and listing updates, with filters, infinite scroll, real-time updates, and deep linking.
*   **Social Profiles & Sharing:** Shareable public profile cards, testimonials system, roommate resume export, and profile share tracking.
*   **Personalization:** Smart Recommendations Feed and an AI "For You" Feed based on user interactions.
*   **AI-Powered Enhancements:** AI Assistant, AI-generated match explanations, listing suggestions, AI tools for agents/companies, AI-suggested meetups, AI Neighborhood Intelligence, and "Pi AI Matchmaker."
*   **Enhanced Chat:** Message reactions, reply threading, voice messages, link previews, typing indicators, online presence, and media/file sharing with multi-image selection and compression. Includes a host role identity system.
*   **Security & Safety:** Robust verification (Instagram, multi-photo, identity, agent license), background checks, block/report system, chat leakage detection, contact info protection, and a Trust Score system.
*   **Monetization & Management:** Boost System for hosts, impression tracking, and tiered subscription plans.
*   **Account Management:** Soft-delete functionality and renter profile pausing.
*   **Referral & Invite System:** User-facing system for inviting friends and earning in-app credits with a rewards ladder.
*   **Community Events & Meetups:** Full event system for creation, discovery, and RSVP.
*   **UI/UX:** Consistent dark theme, collapsible/sticky headers, platform-specific interactions, comprehensive location system with Area Info Cards, and Renter/Host mode switching.
*   **Preferences & Amenities:** Hosts set gender preferences for listings; renters specify household gender preferences. Centralized amenity system and Host Badge System.
*   **Promotions & Promo Codes:** Managed by `promoCodeService.ts` and accessible via `PromotionsScreen.tsx` for admins and `RedeemPromoScreen.tsx` for users.
*   **Web Admin Dashboard:** A legacy HTML admin interface (`web/admin.html`) for promotions, and a new in-app Admin Panel (`screens/web/admin/`) with routes for Dashboard, Users, Moderation, Queue, Promotions, Notifications, Support, and Settings, all RLS-gated.
*   **Web Utilities:** In-app web pages for apartment preferences (`WebApartmentPreferencesScreen`), occupation selection (`WebOccupationPickerScreen`), and plan comparison (`WebPlanComparisonScreen`), sourcing pricing data from `constants/renterPlanLimits.ts` and `utils/hostPricing.ts`.
*   **Web Agent Mode:** Standalone web experience (`screens/web/agent/`) for licensed agents with a shell and routes for Dashboard, Groups, Build Group, Shortlists, Browse Renters, and Messages.
*   **Web Parity Pages:** Nine in-app web screens for events, profile additions (testimonials, interests, lifestyle questions), affiliate program, and renter reviews, sharing a common web shell and brand palette.
*   **Web Company Mode:** Standalone web experience (`screens/web/company/`) for property management companies with a shell and routes for Dashboard, Pipeline, Properties, Team, Analytics, Messages, and Settings.

## Mock Data

Mock data is used exclusively in Expo development builds (`__DEV__` gated) and seeded into AsyncStorage upon first run for new users. Production builds source all data from Supabase.

## Backend

Supabase provides the complete backend infrastructure:
*   **Auth:** Email/password authentication with Row Level Security (RLS).
*   **Database:** PostgreSQL with RLS and computed columns.
*   **Realtime:** Subscriptions for messaging, notifications, typing indicators, and online presence.
*   **Push Notifications:** Handled by a service and Edge Functions.
*   **Storage:** For media assets.
*   **Edge Functions:** Used for webhooks, verification, payments, AI operations, and match calculations, with JWT validation for user functions and HMAC/timing-safe comparison for webhooks/CRON functions.
*   **Neighborhood Knowledge Base:** PostgreSQL table with pre-seeded data for NYC/NJ neighborhoods.

## Technical Decisions

The architecture includes a Babel module resolver, platform-specific UI, performance optimizations (React Native's New Architecture, React Compiler, Reanimated), robust error handling, separate stack navigators with history, and efficient data fetching. Profile editing is consolidated. Type deduplication standardizes field names across the database and application. Server-side plan enforcement is implemented via `_shared/planEnforcement.ts`.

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