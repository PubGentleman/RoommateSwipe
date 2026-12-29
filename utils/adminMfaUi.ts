import { useSyncExternalStore } from 'react';

/** Presentation-only coordination between the admin MFA screens, AdminGate and the Pi notice banner. */
let visibleScreens = 0;
let holding = false;
const listeners = new Set<() => void>();
const holdReleaseListeners = new Set<() => void>();

function emit() { listeners.forEach((l) => l()); }
function subscribe(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; }

export function showAdminMfaScreen(): () => void {
  visibleScreens += 1;
  emit();
  let done = false;
  return () => {
    if (done) return;
    done = true;
    visibleScreens = Math.max(0, visibleScreens - 1);
    emit();
  };
}

export function useAdminMfaScreenVisible(): boolean {
  return useSyncExternalStore(subscribe, () => visibleScreens > 0, () => false);
}

export function isAdminMfaTransitionHeld(): boolean { return holding; }

export function holdAdminMfaTransition() { holding = true; }

export function releaseAdminMfaTransition() {
  if (!holding) return;
  holding = false;
  holdReleaseListeners.forEach((l) => l());
}

export function onAdminMfaTransitionRelease(l: () => void): () => void {
  holdReleaseListeners.add(l);
  return () => { holdReleaseListeners.delete(l); };
}
