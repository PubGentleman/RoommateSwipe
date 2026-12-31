/**
 * "One bottom bar at a time" (Designer spec, FINAL section 3, Dec 30 2026).
 * A page-level button dock (apartment/room detail, roommate detail on mobile web) replaces the glass tab bar
 * while it is mounted. Tied to the dock being mounted, not to the route name.
 */
import { useEffect, useSyncExternalStore } from 'react';

let dockCount = 0;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => l());
}

/** Call from a screen whose bottom button dock is currently rendered (pass false when it is not). */
export function useGlassTabBarDockReplacement(active: boolean): void {
  useEffect(() => {
    if (!active) return;
    dockCount += 1;
    emit();
    return () => {
      dockCount = Math.max(0, dockCount - 1);
      emit();
    };
  }, [active]);
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

/** True while any page-level bottom dock is mounted and the tab bar should step aside. */
export function useGlassTabBarReplacedByDock(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => dockCount > 0,
    () => false,
  );
}

export function __glassTabBarDockCountForTests(): number {
  return dockCount;
}
