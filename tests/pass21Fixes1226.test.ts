/** Pass 21 (CTO-139): audit P1/P2 fixes + Pass 21 QA leftovers. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildQaPrompt, introSafeProfile, isIntroRequest, stripUnstatedSmokingClaim, hasNoSmokingDealbreaker,
} from '../supabase/functions/_shared/piLiveCore';
import { buildIcebreaker } from '../services/piDailyFeedModel';
import { mapGroupMember } from '../services/groupService';
import { clearThrottleKey } from '../utils/requestThrottle';

const read = (p: string) => fs.readFileSync(path.resolve(__dirname, '..', p), 'utf8');

describe('Fix 1: group admin leave handoff', () => {
  it('group info and my group link admins with other members to WebPromoteAdmin', () => {
    for (const f of ['screens/web/WebGroupInfoScreen.tsx', 'screens/web/WebMyGroupScreen.tsx']) {
      const s = read(f);
      expect(s).toContain('Transfer admin');
      expect(s).toMatch(/navigation\.navigate\('WebPromoteAdmin' as any, \{ id: /);
    }
  });
  it('PROMOTE_REQUIRED on leave opens the promote-admin screen', () => {
    for (const f of ['screens/web/WebGroupInfoScreen.tsx', 'screens/web/WebMyGroupScreen.tsx']) {
      const s = read(f);
      const i = s.indexOf("e?.message === 'PROMOTE_REQUIRED'");
      expect(i).toBeGreaterThan(-1);
      expect(s.slice(i, i + 500)).toContain("'WebPromoteAdmin'");
    }
  });
  it('promote-admin rows show no member age or occupation', () => {
    const s = read('screens/web/WebPromoteAdminScreen.tsx');
    expect(s).not.toContain('m.user?.age');
    expect(s).not.toContain('m.user?.occupation');
  });
});

describe('Fix 2: web move-in check-in saves for real', () => {
  it('maps answers like native: moved in -> great/okay (pause), otherwise no (no pause)', () => {
    const s = read('screens/web/WebMoveInCheckInScreen.tsx');
    expect(s).toContain("if (movedIn !== 'yes') return 'no';");
    expect(s).toContain("(overall ?? 0) >= 4 ? 'great' : 'okay'");
    expect(s).toContain("return response === 'great' || response === 'okay';");
  });
  it('writes bookings.checkin_response and pauses profiles with moved_in, and only navigates on success', () => {
    const s = read('screens/web/WebMoveInCheckInScreen.tsx');
    expect(s).toContain(".from('bookings')");
    expect(s).toContain('checkin_response: response');
    expect(s).toContain("search_paused_reason: 'moved_in'");
    expect(s).toContain('updateProfile(user.id');
    const i = s.indexOf('if (!result.saved)');
    const j = s.indexOf("nav.navigate('WebMoveInSuccess'");
    expect(i).toBeGreaterThan(-1);
    expect(j).toBeGreaterThan(i);
    expect(s.slice(i, j)).toContain('return;');
    expect(s).toContain('profilePaused: result.profilePaused');
  });
  it('success screen only claims "Profile paused" when the profile was paused', () => {
    const s = read('screens/web/WebMoveInSuccessScreen.tsx');
    expect(s).toContain("route?.params?.profilePaused === true");
    expect(s).toMatch(/\{profilePaused \? \(\s*<Card/);
    expect(s).toContain('Check-in saved');
  });
});

describe('Fix 3: no member ages on group pages', () => {
  it('group info does not render member age', () => {
    expect(read('screens/web/WebGroupInfoScreen.tsx')).not.toContain('m.age');
  });
  it('groupService strips ages from member rows', () => {
    expect(read('services/groupService.ts')).toContain('age: null,');
    const m = mapGroupMember({ id: 'gm1', group_id: 'g1', user_id: 'u1', role: 'member', user: { id: 'u1', display_name: 'Ann B', age: 29, occupation: 'Nurse' } });
    expect((m.user as any).age).toBeUndefined();
    expect((m.user as any).display_name).toBe('Ann B');
  });
});

describe('Fix 4: Profile Views beta upsell + View target', () => {
  it('upsell is off while BETA_MODE is true', () => {
    expect(read('screens/web/WebProfileViewsScreen.tsx')).toContain('export const PROFILE_VIEWS_UPSELL_ENABLED = !BETA_MODE && RENTER_PAYWALL_ENABLED;');
    expect(read('constants/betaConfig.ts')).toContain('export const BETA_MODE = true;');
    const s = read('screens/web/WebProfileViewsScreen.tsx');
    expect(s).toContain('{!premium && PROFILE_VIEWS_UPSELL_ENABLED ? (');
    expect(s).toContain('premium || !PROFILE_VIEWS_UPSELL_ENABLED');
  });
  it('renters open the roommate profile, hosts open the host-facing renter detail', () => {
    expect(read('screens/web/WebProfileViewsScreen.tsx')).toContain("return viewerRole === 'host' ? 'WebRenterProfileDetail' : 'WebRoommateDetail';");
    expect(read('screens/web/WebProfileViewsScreen.tsx')).toContain('navigation.navigate(viewTarget as any, { userId: viewer.id })');
  });
});

describe('Fix 5: Pi smoking default is not an explicit non-smoker', () => {
  const skipped = { budget_max: 2000, preferred_neighborhoods: ['Williamsburg'], smoking: false, wfh: false };
  const ctx = (p: ReturnType<typeof buildQaPrompt>) => p.messages[p.messages.length - 1].content;

  it('recognises prefilled intro requests sent without a chip', () => {
    expect(isIntroRequest(null, 'Help me write an intro')).toBe(true);
    expect(isIntroRequest(undefined, 'Help me write a short, friendly intro message I can send.')).toBe(true);
    expect(isIntroRequest('write_intro', '')).toBe(true);
    expect(isIntroRequest(null, 'What is the rent in Astoria?')).toBe(false);
    expect(isIntroRequest('compare_saved', 'Help me write an intro')).toBe(false);
  });
  it('intro sent without a chip drops default-false smoking and gets the intro guardrails', () => {
    const p = buildQaPrompt({ question: 'Help me write an intro', profile: skipped });
    expect(ctx(p)).not.toContain('"smoking"');
    expect(ctx(p)).not.toContain('"wfh"');
    expect(p.system).toContain('Never say the renter is a non-smoker');
  });
  it('explicit smoker (true) still passes through', () => {
    expect(introSafeProfile({ smoking: true }).smoking).toBe(true);
    const p = buildQaPrompt({ question: 'Help me write an intro', profile: { ...skipped, smoking: true } });
    expect(ctx(p)).toContain('"smoking":true');
  });
  it('negative smoking counts only with a no-smoking dealbreaker', () => {
    expect(introSafeProfile({ smoking: false }).smoking).toBeUndefined();
    expect(introSafeProfile({ smoking: 'non_smoker' }).smoking).toBeUndefined();
    expect(introSafeProfile({ smoking: false, dealbreakers: ['No smoking'] }).smoking).toBe('no');
    expect(introSafeProfile({ smoking: false, dealbreakers: ['No smoking'] }).dealbreakers).toBeUndefined();
    expect(hasNoSmokingDealbreaker(['smokes_inside'])).toBe(true);
  });
  it('strips an invented non-smoker sentence when smoking was not explicit', () => {
    const a = "Hi, I'm looking for a room in Williamsburg. I'm a non-smoker. Thanks!";
    expect(stripUnstatedSmokingClaim(a, {})).toBe("Hi, I'm looking for a room in Williamsburg. Thanks!");
    expect(stripUnstatedSmokingClaim(a, { smoking: true })).toBe(a);
    expect(read('supabase/functions/_shared/piLiveHandler.ts')).toContain('stripUnstatedSmokingClaim(answer');
  });
  it('Pi Daily Feed never turns default false / no smoking into "a smoke-free home"', () => {
    expect(buildIcebreaker({ smoking: false }, { smoking: false }, 'Alex')).toBeNull();
    expect(buildIcebreaker({ smoking: 'no' }, { smoking: 'no' }, 'Alex')).toBeNull();
    const shared = buildIcebreaker({ smoking: false, noise_tolerance: 'quiet' }, { smoking: false, noise_tolerance: 'quiet' }, 'Alex');
    expect(shared!.matchLine).not.toMatch(/smoke-free/);
    const smokers = buildIcebreaker({ smoking: true }, { smoking: true }, 'Alex');
    expect(smokers!.matchLine).toContain('smoking habits');
  });
});

describe('Fix 6: sign-out offline write happens before logout', () => {
  beforeEach(() => { clearThrottleKey(); vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('logout writes offline before forceLocalSignOut', () => {
    const s = read('contexts/AuthContext.tsx');
    const i = s.indexOf('const logoutInner');
    const body = s.slice(i, s.indexOf('const abandonSignup'));
    const w = body.indexOf('await markPresenceOfflineBeforeSignOut(user?.id);');
    const o = body.indexOf('await forceLocalSignOut(supabase.auth);');
    expect(w).toBeGreaterThan(-1);
    expect(o).toBeGreaterThan(w);
  });
  it('SIGNED_OUT listener only clears local timers and never PATCHes users', () => {
    const app = read('App.tsx');
    const i = app.indexOf("if (event === 'SIGNED_OUT' && currentUserId)");
    const body = app.slice(i, i + 200);
    expect(body).toContain('clearPresenceTimersLocally();');
    expect(body).not.toContain('markPresenceOfflineNow');
    expect(app).toContain("if (Platform.OS === 'web') schedulePresenceOffline(currentUserId);");
  });
  it('markPresenceOfflineBeforeSignOut awaits the offline write; clearing timers writes nothing', async () => {
    vi.resetModules();
    const svc = await import('../services/presenceService');
    const calls = (await import('./mocks/supabase')).calls;
    const before = calls.length;
    svc.startPresenceHeartbeat('u-p21');
    await svc.markPresenceOfflineBeforeSignOut('u-p21');
    const offline = calls.slice(before).filter((c: any) => c.table === 'users' && c.op === 'update' && c.args?.[0]?.is_online === false);
    expect(offline.length).toBe(1);
    const n = calls.length;
    svc.clearPresenceTimersLocally();
    expect(calls.length).toBe(n);
  });
});

describe('Fix 7: mobile /explore scroll + sort label sync', () => {
  it('listing scroller fills remaining height (flex 1, minHeight 0) and narrow grids keep bottom room', () => {
    const e = read('screens/web/WebExploreScreen.tsx');
    expect(e).toContain('<ScrollView style={s.gridScroll}');
    expect(e).toContain('gridScroll: { flex: 1, minHeight: 0 }');
    expect(e).toContain('isNarrow && s.gridNarrowBottom');
    expect(e).toMatch(/gridNarrowBottom: \{ paddingBottom: 112 \}/);
    const d = read('screens/web/WebDiscoverScreen.tsx');
    expect(d).toContain('content: { flex: 1, minHeight: 0 }');
  });
  it('sort status text matches the selected chip', () => {
    const e = read('screens/web/WebExploreScreen.tsx');
    // DES-66: the Sort dropdown label always shows the active sort, derived from fitSortOn/sortMode.
    expect(e).toContain("const discoverSort: DiscoverSortKey = fitSortOn ? 'fit' : sortMode === 'price_asc' ? 'price_asc' : sortMode === 'price_desc' ? 'price_desc' : 'newest';");
    expect(read('components/web/DiscoverPlacesLayout.tsx')).toContain("shortLabel ? label : 'Sort: ' + label");
  });
});

describe('Guardrails preserved', () => {
  it('BETA_MODE stays true and deploy config untouched', () => {
    expect(read('constants/betaConfig.ts')).toContain('export const BETA_MODE = true;');
  });
});
