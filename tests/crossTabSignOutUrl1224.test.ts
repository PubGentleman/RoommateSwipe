/**
 * Cross-tab sign-out (Dec 24 2026): host Tab 2 on /WebMyListings showed the sign-in gate but kept /WebMyListings in the
 * address bar, because React Navigation linking re-synced the kept route after the one-time replaceState('/').
 */
import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { resetUrlAfterCrossTabSignOut, type CrossTabNavLike } from '../utils/crossTabSignOutUrl';

const read = (p: string) => fs.readFileSync(path.resolve(__dirname, '..', p), 'utf8');

/** Fake timers queue: run scheduled callbacks in order. */
function makeScheduler() {
  const q: (() => void)[] = [];
  return {
    schedule: (fn: () => void) => { q.push(fn); },
    runAll(limit = 500) { let n = 0; while (q.length && n < limit) { q.shift()!(); n += 1; } },
    pending: () => q.length,
  };
}

function makeWin(pathname: string, search = '') {
  const win = {
    location: { pathname, search, hash: '' },
    history: {
      state: { id: 'x' },
      replaceState: (_d: unknown, _u: string, url: string) => { win.location.pathname = url; win.location.search = ''; win.location.hash = ''; },
    },
  };
  return win;
}

/**
 * Mimics React Navigation: the signed-in host stack has WebMyListings; after sign-out the signed-out stack mounts and
 * keeps WebMyListings (it is registered there too), and linking writes '/WebMyListings' back to the address bar.
 */
function makeNav(win: ReturnType<typeof makeWin>, opts: { mountAfterTicks: number }) {
  let ticks = 0;
  let route = 'WebMyListings';
  const signedIn = ['WebMyListings', 'WebHostDashboard', 'WebMessages'];
  const signedOut = ['WebHome', 'Login', 'WebMyListings', 'OnboardingProfile'];
  const pathFor = (r: string) => (r === 'WebHome' ? '/' : '/' + r);
  const nav: CrossTabNavLike & { step: () => void; route: () => string } = {
    isReady: () => true,
    getRootState: () => ({ routeNames: ticks >= opts.mountAfterTicks ? signedOut : signedIn }),
    getCurrentRoute: () => ({ name: route }),
    reset: (s) => { route = s.routes[0].name; },
    step: () => {
      ticks += 1;
      // linking sync: the URL follows the current route whenever the navigator state settles
      if (ticks >= opts.mountAfterTicks && !AUTH.test(win.location.pathname)) win.location.pathname = pathFor(route);
    },
    route: () => route,
  };
  return nav;
}
const AUTH = /^\/(login|signup)(\/|$)/i;

describe('cross-tab sign-out resets the address bar to /', () => {
  it('host Tab 2 on /WebMyListings ends on / even when linking re-syncs the kept route', () => {
    const win = makeWin('/WebMyListings');
    const nav = makeNav(win, { mountAfterTicks: 3 });
    const sch = makeScheduler();
    resetUrlAfterCrossTabSignOut(nav, win, { schedule: sch.schedule });
    expect(win.location.pathname).toBe('/');
    // drive time: each scheduled tick also lets linking re-sync
    let guard = 0;
    while (sch.pending() && guard++ < 500) {
      sch.runAll(1);
      nav.step();
    }
    expect(nav.route()).toBe('WebHome');
    expect(win.location.pathname).toBe('/');
  });

  it('a single replaceState (old behavior) would be undone by linking', () => {
    const win = makeWin('/WebMyListings');
    const nav = makeNav(win, { mountAfterTicks: 0 });
    win.history.replaceState(null, '', '/');
    nav.step();
    expect(win.location.pathname).toBe('/WebMyListings');
  });

  it('leaves /login?redirect=... alone', () => {
    const win = makeWin('/login', '?redirect=%2Fsettings');
    const nav = makeNav(win, { mountAfterTicks: 0 });
    const sch = makeScheduler();
    resetUrlAfterCrossTabSignOut(nav, win, { schedule: sch.schedule });
    sch.runAll();
    expect(win.location.pathname).toBe('/login');
    expect(win.location.search).toBe('?redirect=%2Fsettings');
  });

  it('stops touching the URL if the person signs back in during the settle window', () => {
    const win = makeWin('/WebMyListings');
    const nav = makeNav(win, { mountAfterTicks: 0 });
    const sch = makeScheduler();
    let signedIn = false;
    resetUrlAfterCrossTabSignOut(nav, win, { schedule: sch.schedule, isSignedInAgain: () => signedIn });
    sch.runAll(2);
    signedIn = true;
    win.location.pathname = '/settings';
    sch.runAll();
    expect(win.location.pathname).toBe('/settings');
  });

  it('gives up if the signed-out stack never mounts', () => {
    const win = makeWin('/WebMyListings');
    const nav = makeNav(win, { mountAfterTicks: 1e9 });
    const sch = makeScheduler();
    resetUrlAfterCrossTabSignOut(nav, win, { schedule: sch.schedule });
    sch.runAll();
    expect(sch.pending()).toBe(0);
  });

  it('AuthContext storage listener uses the helper', () => {
    const auth = read('contexts/AuthContext.tsx');
    const i = auth.indexOf('onStorage = (e: StorageEvent) => {');
    const body = auth.slice(i, auth.indexOf("window.addEventListener('storage', onStorage)", i));
    expect(body).toContain('setUser(null)');
    expect(body).toContain('resetUrlAfterCrossTabSignOut(');
    expect(body).not.toContain('setItem');
  });
});
