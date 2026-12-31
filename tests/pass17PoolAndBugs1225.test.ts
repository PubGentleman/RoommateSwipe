import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  ACTIVITY_WRITE_THROTTLE_MS,
  AUTH_LOAD_COOLDOWN_MS,
  shouldRunThrottled,
  markThrottled,
  clearThrottleKey,
  shouldSkipAuthLoad,
} from '../utils/requestThrottle';
import {
  SIGNUP_BUSY_MESSAGE,
  SIGNIN_BUSY_MESSAGE,
  formatAuthErrorMessage,
} from '../utils/authErrorMessage';
import { formatGroupBudget } from '../utils/groupBudget';

const ROOT = join(__dirname, '..');
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');

describe('Pass 17 pool resilience & bug fixes', () => {
  beforeEach(() => {
    clearThrottleKey();
  });

  // ── Item 1: requestThrottle ────────────────────────────────────────────────
  describe('utils/requestThrottle', () => {
    it('throttles repeated activity writes for ACTIVITY_WRITE_THROTTLE_MS (5 min)', () => {
      expect(ACTIVITY_WRITE_THROTTLE_MS).toBe(5 * 60 * 1000);
      expect(shouldRunThrottled('last_active:u1', ACTIVITY_WRITE_THROTTLE_MS, 1_000)).toBe(true);
      expect(shouldRunThrottled('last_active:u1', ACTIVITY_WRITE_THROTTLE_MS, 1_000 + 60_000)).toBe(false);
      expect(shouldRunThrottled('last_active:u1', ACTIVITY_WRITE_THROTTLE_MS, 1_000 + ACTIVITY_WRITE_THROTTLE_MS - 1)).toBe(false);
      expect(shouldRunThrottled('last_active:u1', ACTIVITY_WRITE_THROTTLE_MS, 1_000 + ACTIVITY_WRITE_THROTTLE_MS)).toBe(true);
    });

    it('isolates throttle keys per user and allows clearing on logout', () => {
      expect(shouldRunThrottled('last_active:u1', 60_000, 1_000)).toBe(true);
      expect(shouldRunThrottled('last_active:u2', 60_000, 1_000)).toBe(true);
      clearThrottleKey('last_active:u1');
      expect(shouldRunThrottled('last_active:u1', 60_000, 2_000)).toBe(true);
      expect(shouldRunThrottled('last_active:u2', 60_000, 2_000)).toBe(false);
    });

    it('skips non-forced auth reloads inside AUTH_LOAD_COOLDOWN_MS', () => {
      expect(AUTH_LOAD_COOLDOWN_MS).toBeGreaterThanOrEqual(2_000);
      expect(shouldSkipAuthLoad(undefined, AUTH_LOAD_COOLDOWN_MS, 10_000)).toBe(false);
      expect(shouldSkipAuthLoad(10_000, AUTH_LOAD_COOLDOWN_MS, 10_500)).toBe(true);
      expect(shouldSkipAuthLoad(10_000, AUTH_LOAD_COOLDOWN_MS, 10_000 + AUTH_LOAD_COOLDOWN_MS)).toBe(false);
    });

    it('supports explicit markThrottled', () => {
      markThrottled('presence_online:u1', 5_000);
      expect(shouldRunThrottled('presence_online:u1', ACTIVITY_WRITE_THROTTLE_MS, 6_000)).toBe(false);
    });
  });

  // ── Item 2: formatAuthErrorMessage ─────────────────────────────────────────
  describe('utils/authErrorMessage', () => {
    it('replaces empty, {}, [], [object Object], and 5xx/timeout errors with friendly copy', () => {
      expect(formatAuthErrorMessage(null)).toBe(SIGNUP_BUSY_MESSAGE);
      expect(formatAuthErrorMessage('')).toBe(SIGNUP_BUSY_MESSAGE);
      expect(formatAuthErrorMessage('{}')).toBe(SIGNUP_BUSY_MESSAGE);
      expect(formatAuthErrorMessage('[]')).toBe(SIGNUP_BUSY_MESSAGE);
      expect(formatAuthErrorMessage({ message: '[object Object]' })).toBe(SIGNUP_BUSY_MESSAGE);
      expect(formatAuthErrorMessage({ message: '<!DOCTYPE html><html>504 Gateway Time-out</html>' })).toBe(SIGNUP_BUSY_MESSAGE);
      expect(formatAuthErrorMessage({ status: 504, message: '' })).toBe(SIGNUP_BUSY_MESSAGE);
      expect(formatAuthErrorMessage({ message: 'request_timeout' })).toBe(SIGNUP_BUSY_MESSAGE);
      expect(formatAuthErrorMessage({ message: 'PGRST003: timed out acquiring connection' })).toBe(SIGNUP_BUSY_MESSAGE);
      expect(formatAuthErrorMessage({ message: 'context deadline exceeded' }, SIGNIN_BUSY_MESSAGE)).toBe(SIGNIN_BUSY_MESSAGE);
      expect(formatAuthErrorMessage({ message: 'Failed to fetch' })).toBe(SIGNUP_BUSY_MESSAGE);
    });

    it('preserves real validation and duplicate-account error messages', () => {
      expect(formatAuthErrorMessage({ message: 'User already registered' })).toBe('User already registered');
      expect(formatAuthErrorMessage({ message: 'Password should be at least 6 characters' })).toBe('Password should be at least 6 characters');
      expect(formatAuthErrorMessage('Invalid login credentials', SIGNIN_BUSY_MESSAGE)).toBe('Invalid login credentials');
    });
  });

  // ── Item 5: formatGroupBudget ──────────────────────────────────────────────
  describe('utils/groupBudget', () => {
    it('formats max-only budgets as Up to $X without leading dash', () => {
      expect(formatGroupBudget({ budget_max: 2000 })).toBe('Up to $2,000');
      expect(formatGroupBudget({ budget_min: null, budget_max: 3500 })).toBe('Up to $3,500');
    });

    it('formats min+max, min-only, and missing budgets cleanly', () => {
      expect(formatGroupBudget({ budget_min: 1800, budget_max: 2500 })).toBe('$1,800–$2,500');
      expect(formatGroupBudget({ budget_min: 1500, budget_max: null })).toBe('From $1,500');
      expect(formatGroupBudget({})).toBe('Budget TBD');
      expect(formatGroupBudget(null)).toBe('Budget TBD');
    });
  });

  // ── Source invariants for Items 1–9 ────────────────────────────────────────
  describe('source invariants', () => {
    it('Item 1: AuthContext dedupes loadUserFromSupabase, throttles last_active_at, and preserves lock/test hooks', () => {
      const src = read('contexts/AuthContext.tsx');
      expect(src).toContain('inFlightAuthLoadsRef');
      expect(src).toContain('lastAuthLoadAtRef');
      expect(src).toContain('shouldSkipAuthLoad');
      expect(src).toContain("shouldRunThrottled(`last_active:");
      expect(src).toContain('ACTIVITY_WRITE_THROTTLE_MS');
      expect(src).toContain('loadUserFromSupabase = useCallback(');
      expect(src).toContain('applyLocalProfileData');
      expect(src).toContain('await loadUserFromSupabase(session, epoch);');
      expect(src).toContain('scheduleOutsideAuthLock');
      expect(src).toContain('loadUserFromSupabase, applyLocalProfileData');
      expect(src).toContain('formatAuthErrorMessage');

      const presence = read('services/presenceService.ts');
      expect(presence).toContain('ACTIVITY_WRITE_THROTTLE_MS');
      // Pass 19: presence writes go through the transition-aware, persisted shouldWritePresence gate.
      expect(presence).toContain('shouldWritePresence');
      expect(presence).not.toContain('}, 60000);');

      const app = read('App.tsx');
      expect(app).toContain('ACTIVITY_WRITE_THROTTLE_MS');
      expect(app).toContain('shouldRunThrottled');
    });

    it('Item 2: WebSignUpScreen sanitizes auth errors with formatAuthErrorMessage', () => {
      const src = read('screens/web/WebSignUpScreen.tsx');
      expect(src).toContain('formatAuthErrorMessage(e, SIGNUP_BUSY_MESSAGE)');
    });

    it('Item 3: SearchModeSwitcherPill performs a single strict server write and rolls back on failure', () => {
      const intent = read('utils/renterIntent.ts');
      expect(intent).toContain('export async function saveRenterIntentStrict');

      const pill = read('components/SearchModeSwitcherPill.tsx');
      expect(pill).toContain('applyLocalProfileData');
      expect(pill).toContain('saveRenterIntentStrict');
      expect(pill).not.toContain('updateUser(');
    });

    it('Item 4 & 8: WebExploreScreen retries getMyGroups, preserves myGroupId on error, and adapts Apartments heading/chips', () => {
      const src = read('screens/web/WebExploreScreen.tsx');
      // Pass 19: scope=whole shows "Whole Apartments" and hides Private/Shared Room chips too.
      // DES-66: the Places title is "Places in NYC" on every scope.
      expect(read('components/web/DiscoverPlacesLayout.tsx')).toContain("DISCOVER_TITLE = 'Places in NYC'");
      // 08-filters (Dec 29): room type is chosen in the shared Places filters sheet.
      expect(src).toContain('<PlacesFiltersPanel');
      expect(src).toContain('1200');
      expect(src).not.toMatch(/\.catch\(\(\) => \{\s*if \(alive\) setMyGroupId\(null\);\s*\}\)/);

      const detail = read('screens/web/WebListingDetailScreen.tsx');
      expect(detail).toContain('setGroupVote');
      expect(detail).toContain('getGroupVotes');
      expect(detail).toContain('isGroupSeekerProfile');
    });

    it('Item 5: WebMyGroupScreen and WebOpenGroupsScreen use formatGroupBudget', () => {
      expect(read('screens/web/WebMyGroupScreen.tsx')).toContain('formatGroupBudget');
      expect(read('screens/web/WebOpenGroupsScreen.tsx')).toContain('formatGroupBudget');
    });

    it('Item 6: createGroup ensures invite_code, group creation screens use useRef locks, and WebMyGroupScreen exposes Generate invite link', () => {
      const gs = read('services/groupService.ts');
      expect(gs).toContain('!created.invite_code && groupSupportsInviteCode(created)');
      expect(gs).toContain('await getInviteCode(created.id)');

      const ng = read('screens/web/WebNewGroupScreen.tsx');
      expect(ng).toContain('creatingRef = useRef(false)');
      expect(ng).toContain('if (creatingRef.current) return;');

      const gset = read('screens/web/WebGroupSetupScreen.tsx');
      expect(gset).toContain('creatingRef = useRef(false)');
      expect(gset).toContain('if (creatingRef.current) return;');

      const mg = read('screens/web/WebMyGroupScreen.tsx');
      expect(mg).toContain('my-group-generate-invite-card');
      expect(mg).toContain('Generate invite link');
      expect(mg).toContain('regenerateInviteCode');
    });

    it('Item 7: WebMyGroupScreen and WebMyListingsScreen avoid false empty states on error', () => {
      const mg = read('screens/web/WebMyGroupScreen.tsx');
      expect(mg).toContain('my-group-load-error');
      expect(mg).toContain("Couldn't load your group");
      expect(mg).toContain('label="Try again"');

      const ml = read('screens/web/WebMyListingsScreen.tsx');
      expect(ml).toContain('error && listings.length === 0 ? null : listings.length === 0');
    });

    it('Item 9: PiDailyFeedView filters roommate/room picks and updates copy in Whole Apartment mode', () => {
      const src = read('components/pi/PiDailyFeedView.tsx');
      expect(src).toContain('isWholeOrGroupRenterProfile');
      expect(src).toContain("p.kind === 'roommate'");
      expect(src).toContain('Compare my saved apartments');
      expect(src).toContain('Alert me on new apartments');
      // Keep PI_LIVE_CHIPS untouched for piPhase2LiveAi1225.test.ts
      const core = read('supabase/functions/_shared/piLiveCore.ts');
      expect(core).toContain("id: 'compare_saved'");
    });
  });
});
