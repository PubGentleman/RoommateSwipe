/**
 * Tiny event bus so any service or screen can open the renter paywall sheet (mounted once in App.tsx as RenterPaywallHost),
 * and so a purchase / restore can tell every useRenterAccess() hook to re-read access.
 */
import type { RenterFeature, EliteExtra } from '../supabase/functions/_shared/renterPaywall.ts';

export type PaywallReason = RenterFeature | EliteExtra | 'swipe_limit' | 'group_limit';
type Listener = (reason: PaywallReason) => void;
const listeners = new Set<Listener>();
const changeListeners = new Set<() => void>();

export function onRenterPaywallRequest(l: Listener): () => void {
  listeners.add(l);
  return () => { listeners.delete(l); };
}

export function requestRenterPaywall(reason: PaywallReason): void {
  for (const l of Array.from(listeners)) {
    try { l(reason); } catch { /* a listener must never break the caller */ }
  }
}

export function onRenterAccessChanged(l: () => void): () => void {
  changeListeners.add(l);
  return () => { changeListeners.delete(l); };
}

export function notifyRenterAccessChanged(): void {
  for (const l of Array.from(changeListeners)) {
    try { l(); } catch { /* ignore */ }
  }
}

export function _renterPaywallListenerCount(): number { return listeners.size; }
