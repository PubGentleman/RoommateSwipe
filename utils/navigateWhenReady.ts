/**
 * Navigate to a route that only exists after the navigator tree swaps (e.g. right after onboarding is marked complete, RootNavigator replaces the
 * onboarding gate with the signed-in stack). Polls the container until the route is registered, then navigates once. Gives up quietly after
 * `timeoutMs` (the user is then simply on the app's home screen, which is a valid place to be).
 */
export interface NavRefLike {
  isReady: () => boolean;
  getRootState: () => { routeNames?: string[] } | undefined;
  navigate: (name: any, params?: any) => void;
}

export function navigateWhenReady(ref: NavRefLike, name: string, opts: { intervalMs?: number; timeoutMs?: number; params?: any } = {}): Promise<boolean> {
  const interval = opts.intervalMs ?? 100;
  const deadline = Date.now() + (opts.timeoutMs ?? 4000);
  return new Promise((resolve) => {
    const tick = () => {
      try {
        if (ref.isReady() && (ref.getRootState()?.routeNames ?? []).includes(name)) {
          ref.navigate(name, opts.params);
          resolve(true);
          return;
        }
      } catch { /* keep polling */ }
      if (Date.now() >= deadline) { resolve(false); return; }
      setTimeout(tick, interval);
    };
    tick();
  });
}
