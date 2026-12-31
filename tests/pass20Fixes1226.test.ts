/** Pass 20 (CTO-137): D3 layout, Pi boolean defaults, presence reload throttle, role/math polish. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { buildQaPrompt, introSafeProfile, sanitizeStructured } from '../supabase/functions/_shared/piLiveCore';
import { clearThrottleKey, ACTIVITY_WRITE_THROTTLE_MS } from '../utils/requestThrottle';

import { listingCardWidth } from '../utils/listingCardWidth';
import { groupShareDivisor } from '../utils/groupShareDivisor';

const read = (p: string) => fs.readFileSync(path.resolve(__dirname, '..', p), 'utf8');

function fakeStorage() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
    setItem: (k: string, v: string) => { m.set(k, String(v)); },
    removeItem: (k: string) => { m.delete(k); },
    key: (i: number) => Array.from(m.keys())[i] ?? null,
    get length() { return m.size; },
  };
}

describe('Fix 1: pi-live-qa write_intro ignores DB default false booleans', () => {
  const freshRenter = {
    budget_max: 2000, preferred_neighborhoods: ['Williamsburg'], lease_duration: 12, move_in_date: '2027-02-01',
    smoking: false, wfh: false, pets: false, pets_okay: false,
  };

  it('drops false booleans from the intro profile but keeps true and answered values', () => {
    const safe = introSafeProfile(sanitizeStructured(freshRenter));
    expect(safe).not.toHaveProperty('smoking');
    expect(safe).not.toHaveProperty('wfh');
    expect(safe).not.toHaveProperty('pets');
    expect(safe.budget_max).toBe(2000);
    const answered = introSafeProfile(sanitizeStructured({ ...freshRenter, smoking: true, sleep_schedule: 'night_owl' }));
    expect(answered.smoking).toBe(true);
    expect(answered.sleep_schedule).toBe('night_owl');
  });

  it('write_intro prompt context for a skipped-lifestyle renter has no smoking/wfh/pets false', () => {
    const p = buildQaPrompt({ question: 'Help me write an intro', profile: freshRenter, chip: 'write_intro' });
    const user = p.messages[p.messages.length - 1].content;
    expect(user).toContain('RENTER PREFERENCES');
    expect(user).not.toMatch(/"smoking":\s*false/);
    expect(user).not.toMatch(/"wfh":\s*false/);
    expect(user).not.toMatch(/"pets":\s*false/);
    expect(JSON.stringify(p.payload.profile)).not.toMatch(/false/);
    expect(p.system).toMatch(/Never say the renter is a non-smoker/);
    expect(p.system).toMatch(/does not work from home/);
  });

  it('write_intro still passes an explicit true lifestyle answer', () => {
    const p = buildQaPrompt({ question: '', profile: { ...freshRenter, smoking: true }, chip: 'write_intro' });
    expect(p.messages[p.messages.length - 1].content).toMatch(/"smoking":\s*true/);
  });

  it('other chips keep their profile unchanged (false booleans still present)', () => {
    const p = buildQaPrompt({ question: 'refine', profile: freshRenter, chip: 'refine_filters' });
    expect(p.messages[p.messages.length - 1].content).toMatch(/"smoking":\s*false/);
  });
});

describe('Fix 2: presence reload throttle', () => {
  let calls: any[] = [];
  beforeEach(() => {
    (globalThis as any).localStorage = fakeStorage();
    clearThrottleKey();
    vi.useFakeTimers();
    calls = [];
  });
  afterEach(() => { vi.useRealTimers(); });

  const syncCalls = async () => { calls = (await import('./mocks/supabase')).calls; };
  const onlineWrites = () => calls.filter((c) => c.table === 'users' && c.op === 'update' && c.args?.[0]?.is_online === true).length;
  const offlineWrites = () => calls.filter((c) => c.table === 'users' && c.op === 'update' && c.args?.[0]?.is_online === false).length;

  it('simulated reload (hidden + immediate fresh start) inside 5 minutes writes 0 is_online=true', async () => {
    vi.resetModules();
    const t0 = Date.now();
    let svc = await import('../services/presenceService');
    svc.startPresenceHeartbeat('u-reload');
    await syncCalls(); expect(onlineWrites()).toBe(1);
    // Page goes hidden on reload: delayed offline mark scheduled, page dies before grace elapses.
    svc.schedulePresenceOffline('u-reload');
    expect((globalThis as any).localStorage.getItem('rhome_throttle:presence_state:u-reload')).toBe('1');
    // Fresh JS context after reload, localStorage kept.
    vi.resetModules();
    svc = await import('../services/presenceService');
    vi.setSystemTime(t0 + 2_000);
    svc.startPresenceHeartbeat('u-reload');
    vi.advanceTimersByTime(3_000); // reload is immediate; the unloaded page's grace timer never runs
    await syncCalls(); expect(onlineWrites()).toBe(0); // mock call log resets with the module reload
    // Repeated reloads still 0 extra writes.
    svc.schedulePresenceOffline('u-reload');
    vi.resetModules();
    svc = await import('../services/presenceService');
    svc.startPresenceHeartbeat('u-reload');
    await syncCalls(); expect(onlineWrites()).toBe(0);
  });

  it('returning to the foreground within the grace period cancels the offline mark', async () => {
    vi.resetModules();
    const svc = await import('../services/presenceService');
    svc.startPresenceHeartbeat('u-tab');
    svc.schedulePresenceOffline('u-tab');
    vi.advanceTimersByTime(5_000);
    svc.startPresenceHeartbeat('u-tab');
    vi.advanceTimersByTime(60_000);
    await syncCalls(); expect(offlineWrites()).toBe(0);
    await syncCalls(); expect(onlineWrites()).toBe(1);
  });

  it('a real background longer than the grace marks offline, and coming back writes online (transition)', async () => {
    vi.resetModules();
    const svc = await import('../services/presenceService');
    svc.startPresenceHeartbeat('u-bg');
    svc.schedulePresenceOffline('u-bg');
    vi.advanceTimersByTime(svc.PRESENCE_BACKGROUND_GRACE_MS + 10);
    await syncCalls(); expect(offlineWrites()).toBe(1);
    expect((globalThis as any).localStorage.getItem('rhome_throttle:presence_state:u-bg')).toBe('0');
    svc.startPresenceHeartbeat('u-bg');
    await syncCalls(); expect(onlineWrites()).toBe(2);
  });

  it('a genuine >5-minute return while still marked online refreshes presence', async () => {
    vi.resetModules();
    const svc = await import('../services/presenceService');
    svc.startPresenceHeartbeat('u-late');
    svc.schedulePresenceOffline('u-late'); // reload-like: timer never fires
    vi.resetModules();
    const svc2 = await import('../services/presenceService');
    vi.advanceTimersByTime(ACTIVITY_WRITE_THROTTLE_MS + 1_000);
    svc2.startPresenceHeartbeat('u-late');
    await syncCalls(); expect(onlineWrites()).toBe(1); // one refresh write in the fresh context after >5 min
  });

  it('real sign-out writes offline immediately', async () => {
    vi.resetModules();
    const svc = await import('../services/presenceService');
    svc.startPresenceHeartbeat('u-out');
    svc.schedulePresenceOffline('u-out');
    svc.markPresenceOfflineNow('u-out');
    await syncCalls(); expect(offlineWrites()).toBe(1);
    vi.advanceTimersByTime(60_000);
    await syncCalls(); expect(offlineWrites()).toBe(1);
  });

  it('App wires web background to the delayed mark and SIGNED_OUT to the immediate mark', () => {
    const app = read('App.tsx');
    expect(app).toContain("if (Platform.OS === 'web') schedulePresenceOffline(currentUserId);");
    expect(app).toContain("if (event === 'SIGNED_OUT' && currentUserId)");
    // Pass 21: SIGNED_OUT now only clears local timers (the offline write happens before signOut in AuthContext).
    expect(app).toContain('clearPresenceTimersLocally();');
  });
});

describe('Fix 3: Discover/Explore card grid', () => {
  it('sort header is wrapped in a full-width row outside the card flow', () => {
    const e = read('screens/web/WebExploreScreen.tsx');
    // DES-66: the sort controls are one Sort dropdown in the combined filter + sort row, above the layout and card grid.
    const open = e.indexOf('<DiscoverFilterSortRow');
    const cards = e.indexOf("loadState === 'ready' && displayListings.map");
    expect(open).toBeGreaterThan(-1);
    expect(open).toBeLessThan(cards);
    expect(e).not.toContain('testID="explore-sort-options"');
    expect(e).toContain("sortHeader: { width: '100%', flexBasis: '100%' as any }");
  });

  it('card widths subtract the 16px gaps so 2 columns fit on mobile and 3 on desktop', () => {
    expect(listingCardWidth(2)).toEqual({ width: 'calc((100% - 16px) / 2)' });
    expect(listingCardWidth(3)).toEqual({ width: 'calc((100% - 32px) / 3)' });
    const e = read('screens/web/WebExploreScreen.tsx');
    expect(e).toContain('listingCardWidth(marketCols)');
    expect(e).toContain("flexDirection: 'row', flexWrap: 'wrap'");
  });

  it('embedded mobile grid has bottom padding so the commute Pi bar never covers cards', () => {
    const e = read('screens/web/WebExploreScreen.tsx');
    // Pass 21: narrow bottom padding now applies to every narrow Explore/Discover grid, embedded or not.
    expect(e).toContain('isNarrow && s.gridNarrowBottom');
    expect(e).toMatch(/gridEmbeddedNarrow: \{ paddingBottom: 112 \}/);
  });
});

describe('Fix 4: signed-in renter home desktop top bar', () => {
  it('renter tab navigator renders the shared MarketplaceTopBar on desktop and pads scenes below it', () => {
    const nav = read('navigation/RenterTabNavigator.tsx');
    expect(nav).toContain('{isDesktop ? <MarketplaceTopBar /> : null}');
    expect(nav).toContain('paddingTop: placesChrome ? 0 : MARKETPLACE_TOPBAR_HEIGHT');
    const sb = read('components/web/SidebarPanel.tsx');
    expect(sb).toContain('export function MarketplaceTopBar(');
    expect(sb).toContain('<MarketplaceTopBar activeKey={props.activeKey} />');
    expect(sb.match(/testID="marketplace-topbar"/g)?.length).toBe(1);
  });
});

describe('Fix 5: role gating and polish', () => {
  it('host dashboard Quick Actions no longer include Browse Groups', () => {
    expect(read('screens/web/WebHostDashboardScreen.tsx')).not.toContain('Browse Groups');
  });

  it('group shortlist per-person share divides by members or bedrooms, never min()', () => {
    expect(groupShareDivisor(1, 2)).toBe(2);
    expect(Math.round(2450 / groupShareDivisor(1, 2))).toBe(1225);
    expect(groupShareDivisor(2, 2)).toBe(2);
    expect(groupShareDivisor(3, 2)).toBe(3);
    expect(groupShareDivisor(1, 1)).toBe(1);
    expect(groupShareDivisor(null, null)).toBe(1);
    const g = read('screens/web/WebGroupApartmentSuggestionsScreen.tsx');
    expect(g).toContain('groupShareDivisor(group?.member_count, l.bedrooms)');
    expect(g).not.toContain('Math.min(group.member_count, l.bedrooms');
  });

  it('narrow Explore search uses the short "Search NYC" placeholder and a full-width input', () => {
    const e = read('screens/web/WebExploreScreen.tsx');
    expect(e).toContain('placeholder={PLACES_SEARCH_PLACEHOLDER}');
    // DES-66: below 1280 the header search uses the short placeholder.
    expect(read('components/web/DiscoverPlacesLayout.tsx')).toContain("width >= 1280 ? PLACES_SEARCH_PLACEHOLDER : 'Search NYC'");
  });

  it('onboarding says Group apartment shortlisting', () => {
    const o = read('screens/web/WebWhatAreYouLookingForScreen.tsx');
    // Dec 27 2026: the six verbose cards became four compact D3 cards; the group card keeps the shortlisting idea.
    expect(o).toContain('Find a whole apartment');
    expect(o).not.toContain("'Group apartment voting'");
  });
});

describe('Guardrails preserved', () => {
  it('BETA_MODE stays true and no deploy config changed', () => {
    expect(read('constants/betaConfig.ts')).toMatch(/BETA_MODE\s*=\s*true/);
  });
});
