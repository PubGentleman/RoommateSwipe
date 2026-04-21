-- Performance indexes for slow queries
-- Targets: swipe deck (Roommates), listings (Explore), conversations (Messages),
-- groups, notifications, events, blocks, interest cards.

-- ─── Listings (Explore + Saved + Host) ──────────────────────────────
CREATE INDEX IF NOT EXISTS idx_listings_active_created
  ON listings (is_active, is_rented, is_paused, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_listings_host_created
  ON listings (host_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_listings_city
  ON listings (city) WHERE is_active = true;

-- ─── Interest cards (swipe deck — biggest hot path) ─────────────────
CREATE INDEX IF NOT EXISTS idx_interest_cards_sender_action
  ON interest_cards (sender_id, action);
CREATE INDEX IF NOT EXISTS idx_interest_cards_recipient_created
  ON interest_cards (recipient_id, created_at DESC);

-- ─── Users (swipe deck filtering) ───────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_users_role_onboarding
  ON users (role, onboarding_step);
CREATE INDEX IF NOT EXISTS idx_users_last_active
  ON users (last_active_at DESC NULLS LAST);

-- ─── Profiles (joined on every users query) ─────────────────────────
CREATE INDEX IF NOT EXISTS idx_profiles_user_id
  ON profiles (user_id);

-- ─── Boosts (swipe deck join) ───────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_boosts_user_active
  ON boosts (user_id, is_active, expires_at);

-- ─── Matches / messages ─────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_matches_user_id_1
  ON matches (user_id_1, status);
CREATE INDEX IF NOT EXISTS idx_matches_user_id_2
  ON matches (user_id_2, status);
CREATE INDEX IF NOT EXISTS idx_messages_match_created
  ON messages (match_id, created_at DESC);

-- ─── Groups ─────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_groups_created_by
  ON groups (created_by, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_group_members_user
  ON group_members (user_id, group_id);
CREATE INDEX IF NOT EXISTS idx_group_members_group
  ON group_members (group_id);

-- ─── Notifications ──────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_notifications_user_created
  ON notifications (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_unread
  ON notifications (user_id, is_read, created_at DESC) WHERE is_read = false;

-- ─── Blocks ─────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_blocked_users_blocker
  ON blocked_users (blocker_id);

-- ─── Events ─────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_events_starts_at
  ON events (starts_at) WHERE starts_at >= NOW();
CREATE INDEX IF NOT EXISTS idx_event_rsvps_user
  ON event_rsvps (user_id, event_id);

-- ─── Saved listings / searches ──────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_saved_listings_user
  ON saved_listings (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_saved_searches_user
  ON saved_searches (user_id, created_at DESC);

-- ─── Subscriptions ──────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_subscriptions_user
  ON subscriptions (user_id);

-- Update planner stats so it picks the new indexes immediately
ANALYZE;
