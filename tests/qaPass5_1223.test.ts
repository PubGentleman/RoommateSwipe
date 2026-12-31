import { describe, expect, it, vi, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { BUDGET_NO_LIMIT, finiteBudgetMax, formatBudgetDisplay } from '../utils/money';
import { formatBudgetRange } from '../utils/groupInvite';
import {
  UNDER_2K_LABEL,
  effectiveExploreMaxPrice,
  formatExplorePriceChip,
  toggleUnder2kChip,
} from '../utils/explorePriceFilter';
import { dedupeNotifications } from '../utils/webNotificationCopy';
import { raceWithTimeout, raceWithFallback } from '../screens/web/_listings';

const read = (rel: string) => fs.readFileSync(path.resolve(__dirname, '..', rel), 'utf8');

afterEach(() => {
  vi.useRealTimers();
});

describe('QA Pass 5 remaining bug fixes (Dec 23 2026)', () => {
  it('1. Dark-mode left sidebar reads CSS theme variables and uses dark logo tone', () => {
    const sp = read('components/web/SidebarPanel.tsx');
    expect(sp).toContain("import { useThemeContext } from '../../contexts/ThemeContext';");
    expect(sp).toContain("import { webVar } from '../../constants/webThemeVars';");
    expect(sp).toContain("bg: webVar('bg')");
    expect(sp).toContain("ink: webVar('ink')");
    expect(sp).toContain("line: webVar('line')");
    expect(sp).not.toContain("bg: '#FFFFFF'");
    expect(sp).toContain("tone={isDark ? 'onDark' : 'onLight'}");
    expect(sp).toContain("rgba(255,255,255,0.08)");

    const ws = read('components/WebSidebar.tsx');
    expect(ws).toContain("backgroundColor: webVar('bg')");
    expect(ws).toContain("borderRightColor: webVar('line')");
    expect(ws).not.toContain("backgroundColor: '#FFFFFF'");
  });

  it('2. "No limit" (10001) never renders as $10,001/mo and keeps $2,000 listings visible without a cap', () => {
    // finiteBudgetMax treats null, <=0, 10001+, and explicit noLimit as null
    expect(finiteBudgetMax(BUDGET_NO_LIMIT)).toBeNull();
    expect(finiteBudgetMax(10001)).toBeNull();
    expect(finiteBudgetMax(2500, true)).toBeNull();
    expect(finiteBudgetMax(10000)).toBe(10000);
    expect(finiteBudgetMax(2200)).toBe(2200);

    // formatBudgetDisplay never prints $10,001
    expect(formatBudgetDisplay({ min: null, max: 10001, noLimit: true, suffix: '/mo' })).toBe('No limit');
    expect(formatBudgetDisplay({ min: null, max: 10001, suffix: '/mo' })).toBe('No limit');
    expect(formatBudgetDisplay({ min: 1200, max: 10001, suffix: '/mo' })).toBe('From $1,200/mo');
    expect(formatBudgetDisplay({ min: 1200, max: 2500, suffix: '/mo' })).toBe('$1,200-$2,500/mo');
    expect(formatBudgetDisplay({ min: null, max: 2500, suffix: '/mo' })).toBe('Up to $2,500/mo');
    expect(formatBudgetDisplay({ min: null, max: null, emptyLabel: 'Not set' })).toBe('Not set');
    expect(formatBudgetDisplay({ min: null, max: null, emptyLabel: 'Budget flexible' })).toBe('Budget flexible');

    // groupInvite formatBudgetRange ignores 10001 sentinel
    expect(formatBudgetRange(null, 10001)).toBeNull();
    expect(formatBudgetRange(1200, 10001)).toBe('from $1,200');
    expect(formatBudgetRange(1200, 1800)).toBe('$1,200–$1,800');

    // Explore price helpers treat 10001 as no cap so $2,000 listings stay included
    expect(effectiveExploreMaxPrice(10001, [])).toBeNull();
    expect(formatExplorePriceChip(null, 10001, [])).toBeNull();
    expect(effectiveExploreMaxPrice(10001, [UNDER_2K_LABEL])).toBe(1999);
    // Non-destructive Under $2k from Pass 4 stays intact
    const on = toggleUnder2kChip([]);
    expect(effectiveExploreMaxPrice(2200, on)).toBe(1999);
    expect(effectiveExploreMaxPrice(2200, toggleUnder2kChip(on))).toBe(2200);

    // Simulated listing filter with no cap (null or 10001) includes both $2,000 listings
    const rents = [1300, 1450, 1500, 1550, 1600, 1700, 1850, 1950, 2000, 2000];
    const filterBy = (max: number | null, quick: string[]) => {
      const eff = effectiveExploreMaxPrice(max, quick);
      return rents.filter((r) => eff == null || r <= eff);
    };
    expect(filterBy(null, [])).toHaveLength(10);
    expect(filterBy(10001, [])).toHaveLength(10);
    expect(filterBy(2200, [])).toHaveLength(10);
    expect(filterBy(null, [UNDER_2K_LABEL])).toHaveLength(8);

    // Screens wire formatBudgetDisplay and clear 10001 on onboarding load
    for (const file of [
      'components/profile/D3ProfileAndSettingsView.tsx',
      'screens/web/WebRoommateDetailScreen.tsx',
      'screens/web/WebRoommatesScreen.tsx',
    ]) {
      expect(read(file)).toContain('formatBudgetDisplay(');
    }
    expect(read('screens/web/WebExploreScreen.tsx')).toContain('raw.maxPrice < BUDGET_NO_LIMIT');
    expect(read('screens/web/WebRoommateOnboardingScreen.tsx')).toContain('p.budget_max >= BUDGET_NO_LIMIT');
    expect(read('screens/web/WebPlaceSeekerOnboardingScreen.tsx')).toContain('p.budget_max >= BUDGET_NO_LIMIT');
  });

  it('3. All client subscriptions reads use .maybeSingle() to prevent HTTP 406 on free accounts', () => {
    const files = [
      'services/subscriptionService.ts',
      'services/profileService.ts',
      'services/discoverService.ts',
      'services/piMatchingService.ts',
      'services/groupService.ts',
      'services/messageService.ts',
      'contexts/AuthContext.tsx',
      'screens/web/WebPaymentSuccessScreen.tsx',
    ];
    for (const rel of files) {
      const src = read(rel);
      const matches = [...src.matchAll(/\.from\(['"]subscriptions['"]\)[\s\S]{0,160}\.(maybeSingle|single)\(\)/g)];
      expect(matches.length, rel + ' should query subscriptions').toBeGreaterThan(0);
      for (const m of matches) {
        expect(m[1], rel + ' must use maybeSingle()').toBe('maybeSingle');
      }
    }
  });

  it('4. Notification list dedupes realtime + fetch races and unsubscribes cleanly', () => {
    const t0 = '2026-12-23T08:00:00.000Z';
    const t1 = '2026-12-23T08:00:02.000Z';
    const rows = [
      { id: 'n1', type: 'match', body: 'You matched with Brainstorm R.!', data: { matchId: 'm1' }, read: false, created_at: t1 },
      // Exact duplicate id arriving via realtime + refetch race (one marked read)
      { id: 'n1', type: 'match', body: 'You matched with Brainstorm R.!', data: { matchId: 'm1' }, read: true, created_at: t1 },
      // Different row id but same matchId
      { id: 'n2', type: 'interest_accepted', body: 'You matched with Brainstorm R.!', data: { matchId: 'm1' }, read: false, created_at: t0 },
      // Distinct match notification MUST be preserved
      { id: 'n3', type: 'match', body: 'You matched with Closer R.!', data: { matchId: 'm2' }, read: false, created_at: t0 },
      // Distinct message notification MUST be preserved
      { id: 'n4', type: 'message', body: 'Hey there!', data: { matchId: 'm1' }, read: false, created_at: t0 },
      // Same other_user_id + body without matchId within 5 min coalesced
      { id: 'n5', type: 'match', body: 'You matched with Alex!', data: { other_user_id: 'u9' }, read: false, created_at: t1 },
      { id: 'n6', type: 'match', body: 'You matched with Alex!', data: { other_user_id: 'u9' }, read: false, created_at: t0 },
    ];
    const deduped = dedupeNotifications(rows);
    expect(deduped.map((r) => r.id)).toEqual(['n1', 'n3', 'n4', 'n5']);
    // Read state merged cleanly
    expect(deduped[0].read).toBe(true);

    // WebNotificationsScreen calls the returned cleanup function and dedupes both load and realtime
    const wn = read('screens/web/WebNotificationsScreen.tsx');
    expect(wn).toContain('dedupeNotifications(rows || [])');
    expect(wn).toContain('dedupeNotifications([n, ...cur])');
    expect(wn).toContain("if (typeof unsub === 'function') unsub();");
    expect(read('screens/shared/NotificationsScreen.tsx')).toContain('prev.some(x => x.id === mapped.id)');
  });

  it('5. Explore listing loader clears timeout timers and guards stale/unmounted requests', async () => {
    vi.useFakeTimers();
    const clearSpy = vi.spyOn(globalThis, 'clearTimeout');

    // Resolves fast -> timer cleared, resolves with value
    const ok = await raceWithTimeout(Promise.resolve('done'), 10000, 'timeout');
    expect(ok).toBe('done');
    expect(clearSpy).toHaveBeenCalled();

    // Hangs -> rejects with exact message after ms
    const hanging = new Promise<string>(() => {});
    const p = raceWithTimeout(hanging, 5000, 'Loading is taking longer than expected. Please try again.');
    const assertion = expect(p).rejects.toThrow('Loading is taking longer than expected. Please try again.');
    await vi.advanceTimersByTimeAsync(5000);
    await assertion;

    // Fallback helper resolves cleanly on hang or rejection
    const fb1 = await raceWithFallback(Promise.reject(new Error('boom')), 5000, {});
    expect(fb1).toEqual({});
    const fb2Promise = raceWithFallback(new Promise<Record<string, any>>(() => {}), 5000, { fallback: true });
    await vi.advanceTimersByTimeAsync(5000);
    expect(await fb2Promise).toEqual({ fallback: true });

    // useWebListings wires raceWithTimeout, raceWithFallback, seq guard, and mountedRef guard
    const src = read('screens/web/_listings.ts');
    expect(src).toContain('reqSeqRef');
    expect(src).toContain('mountedRef');
    expect(src).toContain('seq !== reqSeqRef.current');
    expect(src).toContain('raceWithTimeout(');
    expect(src).toContain('raceWithFallback(');
  });
});
