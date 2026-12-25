/**
 * Cross-tab sign-out URL reset (Dec 24 2026).
 * When another tab removes the stored Supabase auth token, this tab clears its in-memory user and the signed-out stack
 * mounts. React Navigation keeps the current route when that route also exists in the new stack (e.g. WebMyListings,
 * which signed out shows the "Log in to continue" gate), and its web linking then writes that route's path back into
 * the address bar, undoing a one-time history.replaceState('/'). So after the signed-out stack is mounted, move it to
 * WebHome (path '/') and keep the URL at '/' for a short settle window.
 */
export interface CrossTabNavLike {
  isReady: () => boolean;
  getRootState: () => { routeNames?: string[] } | undefined;
  getCurrentRoute: () => { name?: string } | undefined;
  reset: (state: { index: number; routes: { name: string }[] }) => void;
}

export interface CrossTabWindowLike {
  location: { pathname: string; search?: string; hash?: string };
  history: { replaceState: (data: unknown, unused: string, url: string) => void; state?: unknown };
}

const AUTH_PATH = /^\/(login|signup)(\/|$)/i;

export function resetUrlAfterCrossTabSignOut(
  nav: CrossTabNavLike,
  win: CrossTabWindowLike,
  opts: {
    intervalMs?: number;
    settleMs?: number;
    maxWaitMs?: number;
    schedule?: (fn: () => void, ms: number) => unknown;
    isSignedInAgain?: () => boolean;
    targetRoute?: string;
    targetPath?: string;
  } = {},
): void {
  const intervalMs = opts.intervalMs ?? 50;
  const settleMs = opts.settleMs ?? 1500;
  const maxWaitMs = opts.maxWaitMs ?? 5000;
  const schedule = opts.schedule ?? ((fn, ms) => setTimeout(fn, ms));
  const targetRoute = opts.targetRoute ?? 'WebHome';
  const targetPath = opts.targetPath ?? '/';

  const toTarget = () => {
    try {
      const path = win.location.pathname || '/';
      // For default cross-tab reset to '/', never disturb /login or /signup (they carry ?redirect=...).
      if (targetPath === '/' && AUTH_PATH.test(path)) return;
      if (path !== targetPath || win.location.search || win.location.hash) {
        if (targetPath === '/') win.history.replaceState(win.history.state ?? null, '', '/');
        else win.history.replaceState(win.history.state ?? null, '', targetPath);
      }
    } catch { /* ignore */ }
  };

  toTarget();

  let elapsed = 0;
  let mountedAt: number | null = null;
  const tick = () => {
    elapsed += intervalMs;
    try { if (opts.isSignedInAgain?.()) return; } catch { /* ignore */ }
    let signedOutMounted = false;
    try {
      if (nav.isReady()) {
        const names = nav.getRootState()?.routeNames ?? [];
        signedOutMounted = names.includes('WebHome') && names.includes(targetRoute);
        if (signedOutMounted && nav.getCurrentRoute()?.name !== targetRoute) {
          nav.reset({ index: 0, routes: [{ name: targetRoute }] });
        }
      }
    } catch { /* ignore */ }
    if (signedOutMounted) {
      if (mountedAt === null) mountedAt = elapsed;
      toTarget();
      if (elapsed - mountedAt >= settleMs) return;
    } else if (elapsed >= maxWaitMs) {
      return;
    }
    schedule(tick, intervalMs);
  };
  schedule(tick, intervalMs);
}
